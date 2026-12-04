-- CX-166 partner profile schema draft. Do not apply without representative approval.
begin;

do $$
declare
  v_existing text;
begin
  if to_regclass('public.companies') is null
     or to_regclass('public.normalized_customers') is null
     or to_regclass('public.customer_contacts') is null
     or to_regclass('public.product_suppliers') is null
     or to_regclass('public.company_members') is null then
    raise exception 'CX-166 prerequisite tables are missing';
  end if;
  select string_agg(format('%I.%I', table_name, column_name), ', ' order by table_name, column_name)
    into v_existing
  from information_schema.columns
  where table_schema = 'public' and (
    (table_name = 'customer_contacts' and column_name in ('email'))
    or (table_name = 'normalized_customers' and column_name in ('payment_terms', 'memo', 'business_type', 'business_item', 'closing_day', 'payment_day'))
    or (table_name = 'product_suppliers' and column_name in ('business_type', 'business_item', 'closing_day', 'payment_day', 'bank_name', 'bank_account_last4', 'assigned_staff_member_id'))
  );
  if v_existing is not null then
    raise exception 'CX-166 target columns already exist: %', v_existing;
  end if;
  if to_regclass('public.supplier_contacts') is not null then
    raise exception 'CX-166 target table supplier_contacts already exists';
  end if;
end $$;

alter table public.customer_contacts
  add column email text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'customer_contacts_email_length_check') then
    alter table public.customer_contacts add constraint customer_contacts_email_length_check
      check (email is null or length(email) <= 254);
  end if;
end $$;

alter table public.normalized_customers
  add column payment_terms text,
  add column memo text,
  add column business_type text,
  add column business_item text,
  add column closing_day smallint,
  add column payment_day smallint;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'normalized_customers_partner_days_check') then
    alter table public.normalized_customers add constraint normalized_customers_partner_days_check
      check ((closing_day is null or closing_day between 1 and 31)
        and (payment_day is null or payment_day between 1 and 31));
  end if;
end $$;

alter table public.product_suppliers
  add column business_type text,
  add column business_item text,
  add column closing_day smallint,
  add column payment_day smallint,
  add column bank_name text,
  add column bank_account_last4 text,
  add column assigned_staff_member_id uuid;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'product_suppliers_partner_days_check') then
    alter table public.product_suppliers add constraint product_suppliers_partner_days_check
      check ((closing_day is null or closing_day between 1 and 31)
        and (payment_day is null or payment_day between 1 and 31));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'product_suppliers_bank_last4_check') then
    alter table public.product_suppliers add constraint product_suppliers_bank_last4_check
      check (bank_account_last4 is null or bank_account_last4 ~ '^[0-9]{4}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'product_suppliers_assigned_staff_fk') then
    alter table public.product_suppliers add constraint product_suppliers_assigned_staff_fk
      foreign key (company_id, assigned_staff_member_id)
      references public.company_members(company_id, id)
      on delete set null (assigned_staff_member_id);
  end if;
end $$;

create table public.supplier_contacts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  supplier_id uuid not null,
  role text not null default '담당자',
  name text not null,
  phone text,
  email text,
  memo text,
  is_primary boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint supplier_contacts_supplier_fk foreign key (company_id, supplier_id)
    references public.product_suppliers(company_id, id) on delete cascade,
  constraint supplier_contacts_name_check check (length(btrim(name)) > 0),
  constraint supplier_contacts_email_length_check check (email is null or length(email) <= 254)
);

create index if not exists supplier_contacts_supplier_idx
  on public.supplier_contacts(company_id, supplier_id, sort_order);
create unique index if not exists supplier_contacts_one_primary_uq
  on public.supplier_contacts(company_id, supplier_id) where is_primary;

insert into public.supplier_contacts (
  company_id, supplier_id, role, name, phone, email, is_primary, sort_order
)
select
  supplier.company_id,
  supplier.id,
  '대표',
  coalesce(nullif(btrim(supplier.contact_name), ''), nullif(btrim(supplier.representative_name), ''), '담당자'),
  nullif(btrim(supplier.contact_phone), ''),
  nullif(btrim(supplier.contact_email), ''),
  true,
  0
from public.product_suppliers supplier
where coalesce(supplier.contact_name, supplier.representative_name, supplier.contact_phone, supplier.contact_email) is not null
  and not exists (
    select 1 from public.supplier_contacts contact
    where contact.company_id = supplier.company_id
      and contact.supplier_id = supplier.id
  );

alter table public.supplier_contacts enable row level security;
revoke all on public.supplier_contacts from public, anon, authenticated;
grant all on public.supplier_contacts to service_role;

commit;
