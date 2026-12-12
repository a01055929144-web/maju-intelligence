\set ON_ERROR_STOP on
create role anon; create role authenticated; create role service_role;
create extension if not exists dblink;
create table public.companies(id uuid primary key);
insert into public.companies values ('00000000-0000-4000-8000-000000000001');
\ir 2026-12-01-CX-165-erp-import-executions.sql

do $$ begin
  if has_table_privilege('anon','public.erp_import_executions','select') then raise exception 'anon table access'; end if;
  if not has_table_privilege('service_role','public.erp_import_executions','insert') then raise exception 'service role missing'; end if;
  if not (select relrowsecurity from pg_class where oid='public.erp_import_executions'::regclass) then raise exception 'rls off'; end if;
end $$;

select * from public.claim_erp_import_execution_v1('00000000-0000-4000-8000-000000000001','manual','sales',repeat('a',64));
do $$ begin
  if (select count(*) from public.claim_erp_import_execution_v1('00000000-0000-4000-8000-000000000001','manual','sales',repeat('a',64)) where claimed) <> 0 then raise exception 'duplicate claimed'; end if;
  begin
    insert into public.erp_import_executions(company_id,source,file_kind,file_sha256,result) values(gen_random_uuid(),'manual','sales',repeat('b',64),'claimed');
    raise exception 'missing company accepted';
  exception when foreign_key_violation then null; end;
end $$;
update public.erp_import_executions set result='failed';
do $$ begin
  if (select count(*) from public.claim_erp_import_execution_v1('00000000-0000-4000-8000-000000000001','manual','sales',repeat('a',64)) where claimed) <> 1 then raise exception 'failed retry not claimed'; end if;
end $$;

-- A writer that started first commits before down gets its exclusive lock; the guard then preserves that evidence.
truncate public.erp_import_executions;
select dblink_connect('writer', 'dbname=' || current_database());
select dblink_send_query('writer', $$begin;
  insert into public.erp_import_executions(company_id,source,file_kind,file_sha256,result)
  values('00000000-0000-4000-8000-000000000001','bot','purchase',repeat('b',64),'claimed');
  select pg_sleep(1); commit;$$);
select pg_sleep(0.2);
\set ON_ERROR_STOP off
\ir 2026-12-01-CX-165-erp-import-executions.down.sql
\set ON_ERROR_STOP on
select * from dblink_get_result('writer') as t(value text);
select dblink_disconnect('writer');
do $$ begin
  if to_regclass('public.erp_import_executions') is null then raise exception 'guard dropped evidence'; end if;
  if (select count(*) from public.erp_import_executions where file_sha256=repeat('b',64)) <> 1 then raise exception 'concurrent writer evidence lost'; end if;
end $$;
truncate public.erp_import_executions;
\ir 2026-12-01-CX-165-erp-import-executions.down.sql
do $$ begin if to_regclass('public.erp_import_executions') is not null then raise exception 'empty down failed'; end if; end $$;
