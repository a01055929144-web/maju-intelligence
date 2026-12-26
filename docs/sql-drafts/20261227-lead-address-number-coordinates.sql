-- 12/27 리드 좌표 재정리: 주소 속 숫자("신촌로9길 12, 1층" → 위도 12·경도 1)가 좌표로 저장된 행을 비운다.
-- 원인: lib/tmap.ts parseGeoPointFromText가 주소 안 "숫자, 숫자"를 좌표로 읽었고, 거래처 근처 리드 찾기가 그 값을 저장했다(#2299에서 막음).
-- 운영 확인(12/27 07:5x): 대표 회사 144행, 전부 gov_restaurant_api, 위도 -59~90 · 경도 1~151. 12/21 정리 뒤 다시 들어온 값.
-- 좌표를 비우면 지도는 주소로 다시 찾는다. 지운 값은 새 백업 표에 남기고 down으로 되돌린다.
-- 12/21 백업 표(_20261221)와 id가 겹칠 수 있어 새 표를 쓴다.
-- Draft only; do not run without DB approval.
begin;
set local lock_timeout = '5s';

create table if not exists public.business_permit_leads_coord_backup_20261227 (
  id uuid primary key,
  company_id uuid not null,
  latitude numeric,
  longitude numeric,
  backed_up_at timestamptz not null default now()
);
alter table public.business_permit_leads_coord_backup_20261227 enable row level security;
revoke all on public.business_permit_leads_coord_backup_20261227 from public, anon, authenticated;
grant select, insert, delete on public.business_permit_leads_coord_backup_20261227 to service_role;

insert into public.business_permit_leads_coord_backup_20261227(id, company_id, latitude, longitude)
select id, company_id, latitude, longitude
  from public.business_permit_leads
 where latitude is not null
   and (latitude not between 33 and 39 or longitude is null or longitude not between 124 and 132)
on conflict (id) do nothing;

update public.business_permit_leads lead
   set latitude = null, longitude = null
  from public.business_permit_leads_coord_backup_20261227 backup
 where backup.id = lead.id
   and lead.latitude is not distinct from backup.latitude
   and lead.longitude is not distinct from backup.longitude;

insert into public.admin_audit_logs(action, target_type, metadata)
select 'db_migration_applied', 'sql_draft',
       jsonb_build_object('file', 'docs/sql-drafts/20261227-lead-address-number-coordinates.sql',
                          'rows_backed_up', (select count(*) from public.business_permit_leads_coord_backup_20261227));

commit;
