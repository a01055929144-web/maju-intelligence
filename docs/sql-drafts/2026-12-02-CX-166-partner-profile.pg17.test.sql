\set ON_ERROR_STOP on

create extension if not exists pgcrypto;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;

drop table if exists public.supplier_contacts cascade;
drop table if exists public.customer_contacts cascade;
drop table if exists public.product_suppliers cascade;
drop table if exists public.normalized_customers cascade;
drop table if exists public.company_members cascade;
drop table if exists public.companies cascade;

create table public.companies(id uuid primary key);
create table public.company_members(
  id uuid primary key,
  company_id uuid not null references public.companies(id),
  unique(company_id, id)
);
create table public.normalized_customers(
  id uuid primary key,
  company_id uuid not null references public.companies(id),
  unique(company_id, id)
);
create table public.customer_contacts(
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  customer_id uuid not null references public.normalized_customers(id),
  role text not null,
  name text not null,
  phone text,
  memo text,
  is_primary boolean not null default false,
  sort_order integer not null default 0
);
create table public.product_suppliers(
  id uuid primary key,
  company_id uuid not null references public.companies(id),
  name text not null,
  representative_name text,
  contact_name text,
  contact_phone text,
  contact_email text,
  unique(company_id, id)
);

insert into public.companies values
  ('10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002');
insert into public.company_members values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002');
insert into public.normalized_customers values
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001');
insert into public.product_suppliers values
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '합성 매입처', '합성 대표', '합성 담당', '01000000000', 'synthetic@example.test'),
  ('40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', '다른 회사 합성 매입처', null, null, null, null);

\ir 2026-12-02-CX-166-partner-profile.sql
\ir 2026-12-02-CX-166-partner-profile.sql

do $$
begin
  if (select count(*) from public.supplier_contacts where supplier_id = '40000000-0000-4000-8000-000000000001' and is_primary) <> 1 then
    raise exception 'CX-166 legacy supplier contact was not preserved';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.supplier_contacts'::regclass) then
    raise exception 'CX-166 supplier_contacts RLS is disabled';
  end if;
  if has_table_privilege('anon', 'public.supplier_contacts', 'SELECT')
     or has_table_privilege('authenticated', 'public.supplier_contacts', 'SELECT')
     or not has_table_privilege('service_role', 'public.supplier_contacts', 'SELECT,INSERT,UPDATE,DELETE') then
    raise exception 'CX-166 supplier_contacts privileges are unsafe';
  end if;

  update public.normalized_customers
    set payment_terms = '합성 결제조건', closing_day = 31, payment_day = 10
    where id = '30000000-0000-4000-8000-000000000001';
  update public.product_suppliers
    set bank_account_last4 = '1234', assigned_staff_member_id = '20000000-0000-4000-8000-000000000001'
    where id = '40000000-0000-4000-8000-000000000001';

  begin
    insert into public.supplier_contacts(company_id, supplier_id, name)
    values ('10000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000001', '회사 경계 위반');
    raise exception 'CX-166 cross-company supplier contact was accepted';
  exception when foreign_key_violation then null;
  end;

  begin
    update public.product_suppliers set bank_account_last4 = '12345'
    where id = '40000000-0000-4000-8000-000000000001';
    raise exception 'CX-166 full account-like value was accepted';
  exception when check_violation then null;
  end;
end $$;

delete from public.supplier_contacts;
update public.customer_contacts set email = null;
update public.normalized_customers set payment_terms = null, memo = null, business_type = null,
  business_item = null, closing_day = null, payment_day = null;
update public.product_suppliers set business_type = null, business_item = null, closing_day = null,
  payment_day = null, bank_name = null, bank_account_last4 = null, assigned_staff_member_id = null;

\ir 2026-12-02-CX-166-partner-profile.down.sql

do $$
begin
  if to_regclass('public.supplier_contacts') is not null then
    raise exception 'CX-166 down did not remove supplier_contacts';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'product_suppliers' and column_name = 'bank_account_last4'
  ) then
    raise exception 'CX-166 down did not remove supplier profile columns';
  end if;
end $$;

select 'cx166_partner_profile_pg17_pass' as result;
