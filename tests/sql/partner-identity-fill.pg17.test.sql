\set ON_ERROR_STOP on
-- 12/22 거래처 사업자번호 채우기 초안 시험(버리는 PG17 DB, 합성 자료).
do $$ begin if current_setting('server_version_num')::int / 10000 <> 17 then raise exception 'pg17_required'; end if; end $$;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end $$;
create table public.companies(id uuid primary key);
create table public.normalized_customers(id uuid primary key, company_id uuid not null, customer_name text, business_registration_number text, representative_name text, phone text, duplicate_of uuid);
create table public.product_suppliers(id uuid primary key, company_id uuid not null, name text, business_number text, representative_name text, contact_phone text, updated_at timestamptz default now());
\set c '''04ebb7bb-8da0-4723-8211-f2a947939344'''
insert into public.companies values (:c);
insert into public.normalized_customers values ('10000000-0000-4000-8000-000000000001',:c,'합성매장',null,'','010-0000-0000',null),('10000000-0000-4000-8000-000000000002',:c,'번호 있는 매장','1111111119',null,null,null),
 ('10000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000002','남의 매장',null,null,null,null);
insert into public.product_suppliers(id,company_id,name) values ('20000000-0000-4000-8000-000000000001',:c,'합성농산');

-- 이미 번호가 있거나 다른 회사 거래처가 섞이면 전부 취소된다.
\set ON_ERROR_STOP off
\set rows '[{"kind":"customer","id":"10000000-0000-4000-8000-000000000001","name":"합성매장","biz":"2208162517"},{"kind":"customer","id":"10000000-0000-4000-8000-000000000002","name":"번호 있는 매장","biz":"1248100998"}]'
\ir ../../docs/sql-drafts/20261222-partner-identity-fill.sql
rollback;
\set rows '[{"kind":"customer","id":"10000000-0000-4000-8000-000000000003","name":"남의 매장","biz":"2208162517"}]'
\ir ../../docs/sql-drafts/20261222-partner-identity-fill.sql
rollback;
\set ON_ERROR_STOP on
do $$ begin if (select count(*) from public.normalized_customers where business_registration_number is not null)<>1 then raise exception 'must_not_change'; end if; end $$;

\set rows '[{"kind":"customer","id":"10000000-0000-4000-8000-000000000001","name":"합성매장","biz":"2208162517","owner":"가대표","phone":"02-000-0000"},{"kind":"supplier","id":"20000000-0000-4000-8000-000000000001","name":"합성농산","biz":"1248100998","owner":"나대표","phone":"02-111-1111"}]'
\ir ../../docs/sql-drafts/20261222-partner-identity-fill.sql
do $$ begin
  if not exists(select 1 from public.normalized_customers where customer_name='합성매장' and business_registration_number='2208162517' and representative_name='가대표' and phone='010-0000-0000') then raise exception 'customer_fill'; end if;
  if not exists(select 1 from public.product_suppliers where business_number='1248100998' and contact_phone='02-111-1111') then raise exception 'supplier_fill'; end if;
  if has_table_privilege('anon','public.partner_identity_backup_20261222','select') then raise exception 'backup_public'; end if;
end $$;
update public.product_suppliers set contact_phone='02-999-9999';
\ir ../../docs/sql-drafts/20261222-partner-identity-fill.down.sql
do $$ begin
  if not exists(select 1 from public.normalized_customers where customer_name='합성매장' and business_registration_number is null and phone='010-0000-0000') then raise exception 'customer_down'; end if;
  if not exists(select 1 from public.product_suppliers where business_number is null and contact_phone='02-999-9999') then raise exception 'supplier_down_keeps_edits'; end if;
end $$;
\echo partner identity fill: ok
