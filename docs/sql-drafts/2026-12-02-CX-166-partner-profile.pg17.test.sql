\set ON_ERROR_STOP on
create extension if not exists pgcrypto;
create extension if not exists dblink;
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end $$;

create table public.companies(id uuid primary key);
create table public.company_members(id uuid primary key,company_id uuid not null references public.companies(id),unique(company_id,id));
create table public.normalized_customers(id uuid primary key,company_id uuid not null references public.companies(id),unique(company_id,id));
create table public.customer_contacts(id uuid primary key default gen_random_uuid(),company_id uuid not null references public.companies(id),customer_id uuid not null references public.normalized_customers(id),role text not null,name text not null,phone text,memo text,is_primary boolean not null default false,sort_order integer not null default 0);
create table public.product_suppliers(id uuid primary key,company_id uuid not null references public.companies(id),name text not null,representative_name text,contact_name text,contact_phone text,contact_email text,unique(company_id,id));
insert into public.companies values ('10000000-0000-4000-8000-000000000001'),('10000000-0000-4000-8000-000000000002');
insert into public.company_members values ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002');
insert into public.normalized_customers values ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001');
insert into public.product_suppliers values ('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','합성 매입처','합성 대표','합성 담당','01000000000','synthetic@example.test'),('40000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','다른 회사 합성 매입처',null,null,null,null);

-- Pre-existing contact schema owned by the earlier supplier contact change.
create table public.supplier_contacts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  supplier_id uuid not null,
  name text not null,
  is_primary boolean not null default false,
  constraint supplier_contacts_supplier_fk foreign key (company_id, supplier_id)
    references public.product_suppliers(company_id, id) on delete cascade
);
create unique index supplier_contacts_one_primary_uq
  on public.supplier_contacts(company_id, supplier_id) where is_primary;
alter table public.supplier_contacts enable row level security;
revoke all on public.supplier_contacts from public, anon, authenticated;
grant select, insert, update, delete on public.supplier_contacts to service_role;
insert into public.supplier_contacts(company_id, supplier_id, name, is_primary) values
  ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','합성 기본 연락처',true),
  ('10000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002','다른 회사 합성 연락처',false);

create temp view cx166_contacts_state as
select c.oid, c.relowner, c.relacl, c.relrowsecurity, c.relforcerowsecurity,
  (select jsonb_agg(to_jsonb(contact) order by contact.id) from public.supplier_contacts contact) as rows,
  (select array_agg(pg_get_constraintdef(oid) order by conname) from pg_constraint where conrelid = c.oid) as constraints,
  (select array_agg(pg_get_indexdef(indexrelid) order by indexrelid) from pg_index where indrelid = c.oid) as indexes
from pg_class c
where c.oid = 'public.supplier_contacts'::regclass;
create temp table cx166_contacts_before as table cx166_contacts_state;

create function pg_temp.assert_cx166_contacts_preserved() returns void language plpgsql as $$
begin
  if not exists (
    select 1 from cx166_contacts_state current_state
    cross join cx166_contacts_before original_state
    where current_state is not distinct from original_state
  ) then
    raise exception 'CX-166 changed the pre-existing supplier_contacts table, rows or permissions';
  end if;
end $$;

-- A nullable column that predates CX-166 must make the up script refuse ownership.
alter table public.normalized_customers add column memo text;
\set ON_ERROR_STOP off
\ir 2026-12-02-CX-166-partner-profile.sql
\set ON_ERROR_STOP on
do $$ begin
  if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='normalized_customers' and column_name='memo')
     or exists(select 1 from information_schema.columns where table_schema='public' and table_name='product_suppliers' and column_name='bank_account_last4') then
    raise exception 'CX-166 pre-existing nullable column was not preserved';
  end if;
end $$;
select pg_temp.assert_cx166_contacts_preserved();
alter table public.normalized_customers drop column memo;

\ir 2026-12-02-CX-166-partner-profile.sql
select pg_temp.assert_cx166_contacts_preserved();
do $$ begin
  update public.normalized_customers set payment_terms='합성 결제조건',closing_day=31,payment_day=10 where id='30000000-0000-4000-8000-000000000001';
  update public.product_suppliers set assigned_staff_member_id='20000000-0000-4000-8000-000000000001' where id='40000000-0000-4000-8000-000000000001';
  begin
    insert into public.supplier_contacts(company_id,supplier_id,name) values ('10000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000001','회사 경계 위반');
    raise exception 'cross-company contact accepted';
  exception when foreign_key_violation then null; end;
  begin
    update public.product_suppliers set bank_account_last4='12345' where id='40000000-0000-4000-8000-000000000001';
    raise exception 'full account-like value accepted';
  exception when check_violation then null; end;
end $$;

-- Two real connections prove the down lock waits for an in-flight writer.
create or replace function public.cx166_test_lock_and_count() returns bigint language plpgsql as $$
declare v_count bigint;
begin
  lock table public.customer_contacts,public.normalized_customers,public.product_suppliers in access exclusive mode;
  select count(*) into v_count from public.product_suppliers where bank_account_last4='1234';
  return v_count;
end $$;
select dblink_connect('cx166_writer',format('dbname=%s',current_database()));
select dblink_connect('cx166_down',format('dbname=%s',current_database()));
select pid from dblink('cx166_writer','select pg_backend_pid()') as t(pid integer) \gset writer_
select pid from dblink('cx166_down','select pg_backend_pid()') as t(pid integer) \gset down_
select dblink_exec('cx166_writer','begin');
select dblink_exec('cx166_writer',$$update public.product_suppliers set bank_account_last4='1234' where id='40000000-0000-4000-8000-000000000001'$$);
select dblink_send_query('cx166_down','select public.cx166_test_lock_and_count()');
create temp table cx166_pids(writer_pid integer,down_pid integer);
insert into cx166_pids values (:writer_pid,:down_pid);
do $$ declare v_writer integer;v_down integer;
begin
  select writer_pid,down_pid into v_writer,v_down from cx166_pids;
  for attempt in 1..50 loop exit when v_writer=any(pg_blocking_pids(v_down));perform pg_sleep(0.1);end loop;
  if not v_writer=any(pg_blocking_pids(v_down)) then raise exception 'down did not block behind writer';end if;
end $$;
select dblink_exec('cx166_writer','commit');
create temp table cx166_down_result(locked_count bigint);
insert into cx166_down_result select locked_count from dblink_get_result('cx166_down') as t(locked_count bigint);
do $$ begin if (select locked_count from cx166_down_result) is distinct from 1::bigint then raise exception 'down lock missed committed writer';end if;end $$;
select dblink_disconnect('cx166_writer');
select dblink_disconnect('cx166_down');
drop function public.cx166_test_lock_and_count();

-- The actual down must reject committed evidence and keep schema/data.
\set ON_ERROR_STOP off
\ir 2026-12-02-CX-166-partner-profile.down.sql
\set ON_ERROR_STOP on
do $$ begin
  if not exists(select 1 from public.product_suppliers where bank_account_last4='1234') then raise exception 'guarded down lost concurrent profile data';end if;
end $$;

select pg_temp.assert_cx166_contacts_preserved();
update public.customer_contacts set email=null;
update public.normalized_customers set payment_terms=null,memo=null,business_type=null,business_item=null,closing_day=null,payment_day=null;
update public.product_suppliers set business_type=null,business_item=null,closing_day=null,payment_day=null,bank_name=null,bank_account_last4=null,assigned_staff_member_id=null;
\ir 2026-12-02-CX-166-partner-profile.down.sql
select pg_temp.assert_cx166_contacts_preserved();
do $$ begin
  if exists(select 1 from information_schema.columns where table_schema='public' and table_name='product_suppliers' and column_name='bank_account_last4') then raise exception 'down did not remove profile columns';end if;
end $$;
select 'cx166_partner_profile_pg17_pass' as result;
