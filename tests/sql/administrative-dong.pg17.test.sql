-- PG17: administrative_dong 초안·down 검증. 합성 데이터만.
\set ON_ERROR_STOP 1
create table public.business_permit_leads (id uuid primary key, company_id uuid not null);
create table public.normalized_customers (id uuid primary key, company_id uuid not null);
create table public.store_profiles (id uuid primary key);
insert into public.business_permit_leads values ('00000000-0000-4000-8000-0000000000a1','00000000-0000-4000-8000-0000000000c1');
\ir ../../docs/sql-drafts/20261229-administrative-dong.sql
\ir ../../docs/sql-drafts/20261229-administrative-dong.sql
update public.business_permit_leads set administrative_dong='합성동' where id='00000000-0000-4000-8000-0000000000a1';
do $$ begin
  begin update public.business_permit_leads set administrative_dong='x'; raise exception 'short value allowed'; exception when check_violation then null; end;
  if (select administrative_dong from public.business_permit_leads) <> '합성동' then raise exception 'value lost'; end if;
  if to_regclass('public.business_permit_leads_company_dong_idx') is null then raise exception 'index missing'; end if;
end $$;
\ir ../../docs/sql-drafts/20261229-administrative-dong.down.sql
do $$ begin
  if exists (select 1 from information_schema.columns where table_name='business_permit_leads' and column_name='administrative_dong') then raise exception 'down failed'; end if;
end $$;
\echo 'administrative_dong PG17 OK'
