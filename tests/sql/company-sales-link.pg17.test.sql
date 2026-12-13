\set ON_ERROR_STOP on
do $$ begin if current_setting('server_version_num')::int / 10000 <> 17 then raise exception 'pg17_required'; end if; end $$;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end $$;
create table public.companies(id uuid primary key);
create table public.store_accounts(id uuid primary key, company_id uuid not null, customer_review_status text not null default 'confirmed' check (customer_review_status in ('needs_review','confirmed')));
create table public.store_owner_activation_requests(company_id uuid not null, store_account_id uuid not null, public_idempotency_key uuid);
grant select on public.companies, public.store_owner_activation_requests to service_role;
grant select, insert on public.store_accounts to service_role;
\ir ../../docs/sql-drafts/20261213-company-sales-link.sql
\ir ../../docs/sql-drafts/20261213-company-sales-link.sql

insert into companies(id) values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
update companies set public_signup_needs_review = true where id = '00000000-0000-0000-0000-000000000001';
-- a1: public sign-up, company on. a2: invited store. a3: public sign-up, company off. a4: no request row.
insert into store_owner_activation_requests values
  ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000a1',gen_random_uuid()),
  ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000a2',null),
  ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000a3',gen_random_uuid());
set role service_role;
insert into store_accounts(id,company_id) values
  ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-000000000002'),
  ('00000000-0000-0000-0000-0000000000a4','00000000-0000-0000-0000-000000000001');
reset role;
do $$ begin
  if (select string_agg(right(id::text,2)||':'||customer_review_status, ',' order by id) from store_accounts)
     <> 'a1:needs_review,a2:confirmed,a3:confirmed,a4:confirmed' then raise exception 'review status wrong'; end if;
  if has_function_privilege('anon','public.store_account_public_signup_review_v1()','execute') then raise exception 'anon execute'; end if;
end $$;

\ir ../../docs/sql-drafts/20261213-company-sales-link.down.sql
do $$ begin
  if to_regprocedure('public.store_account_public_signup_review_v1()') is not null
     or exists(select 1 from information_schema.columns where table_name='companies' and column_name='public_signup_needs_review')
    then raise exception 'down failed'; end if;
  if (select customer_review_status from store_accounts where id='00000000-0000-0000-0000-0000000000a1') <> 'needs_review' then raise exception 'down lost state'; end if;
end $$;
\echo company_sales_link_pg17_pass
