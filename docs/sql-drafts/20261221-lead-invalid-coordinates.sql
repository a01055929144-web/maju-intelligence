-- 12/21 리드 지도 백지 수정: 한국 범위를 벗어난 좌표(위도 33~39, 경도 124~132 밖)를 비운다.
-- 운영 확인: 제이에스리테일 540행(gov_restaurant_api 539, seoul_opendata_api 1). 값 예: 위도 1·3·80, 경도 1·136·180.
-- 이 좌표가 지도 화면 맞추기(setBounds)에 들어가 지도 중심이 위도 166으로 가서 타일이 하나도 안 나온다.
-- 좌표를 비우면 지도는 주소로 다시 찾는다(기존 동작). 지운 값은 백업 표에 남기고, down으로 되돌릴 수 있다.
-- Draft only; do not run without DB approval.
begin;
set local lock_timeout = '5s';

create table if not exists public.business_permit_leads_coord_backup_20261221 (
  id uuid primary key,
  company_id uuid not null,
  latitude numeric,
  longitude numeric,
  backed_up_at timestamptz not null default now()
);
alter table public.business_permit_leads_coord_backup_20261221 enable row level security;
revoke all on public.business_permit_leads_coord_backup_20261221 from public, anon, authenticated;
grant select, insert, delete on public.business_permit_leads_coord_backup_20261221 to service_role;

insert into public.business_permit_leads_coord_backup_20261221(id, company_id, latitude, longitude)
select id, company_id, latitude, longitude
  from public.business_permit_leads
 where latitude is not null
   and (latitude not between 33 and 39 or longitude is null or longitude not between 124 and 132)
on conflict (id) do nothing;

update public.business_permit_leads lead
   set latitude = null, longitude = null
  from public.business_permit_leads_coord_backup_20261221 backup
 where backup.id = lead.id
   and lead.latitude is not distinct from backup.latitude
   and lead.longitude is not distinct from backup.longitude;

commit;
