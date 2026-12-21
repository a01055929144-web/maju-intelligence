\set ON_ERROR_STOP on
-- 12/21 리드 좌표 정리 초안 시험(버리는 PG17 DB).
do $$ begin if current_setting('server_version_num')::int / 10000 <> 17 then raise exception 'pg17_required'; end if; end $$;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end $$;
create table public.business_permit_leads(id uuid primary key, company_id uuid not null, latitude numeric, longitude numeric);
insert into public.business_permit_leads values
  ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',37.5,127.0),
  ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001',1,136),
  ('10000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001',80,1),
  ('10000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000002',37.1,null),
  ('10000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000002',null,null);
\ir ../../docs/sql-drafts/20261221-lead-invalid-coordinates.sql
\ir ../../docs/sql-drafts/20261221-lead-invalid-coordinates.sql
do $$ begin
  if (select count(*) from public.business_permit_leads where latitude is null) <> 4 then raise exception 'coords_not_cleared'; end if;
  if (select latitude from public.business_permit_leads where id='10000000-0000-4000-8000-000000000001') <> 37.5 then raise exception 'valid_changed'; end if;
  if (select count(*) from public.business_permit_leads_coord_backup_20261221) <> 3 then raise exception 'backup_count'; end if;
  if has_table_privilege('anon','public.business_permit_leads_coord_backup_20261221','select') then raise exception 'backup_acl'; end if;
end $$;
-- 정리 뒤 주소로 새 좌표가 들어온 행은 down이 덮어쓰지 않는다.
update public.business_permit_leads set latitude=35.1, longitude=129.0 where id='10000000-0000-4000-8000-000000000003';
\ir ../../docs/sql-drafts/20261221-lead-invalid-coordinates.down.sql
do $$ begin
  if (select latitude from public.business_permit_leads where id='10000000-0000-4000-8000-000000000002') <> 1 then raise exception 'down_restore'; end if;
  if (select latitude from public.business_permit_leads where id='10000000-0000-4000-8000-000000000003') <> 35.1 then raise exception 'down_overwrote_new'; end if;
  if (select latitude from public.business_permit_leads where id='10000000-0000-4000-8000-000000000004') <> 37.1 then raise exception 'down_restore_partial'; end if;
  if to_regclass('public.business_permit_leads_coord_backup_20261221') is not null then raise exception 'down_backup_left'; end if;
end $$;
select 'lead invalid coordinates PG17 ok' as result;
