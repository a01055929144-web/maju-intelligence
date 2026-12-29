-- CX-166 partner profile schema draft. Do not apply without representative approval.
-- supplier_contacts is an existing prerequisite with its own migration.
begin;

do $$
declare
  v_existing text;
begin
  if to_regclass('public.companies') is null
     or to_regclass('public.normalized_customers') is null
     or to_regclass('public.customer_contacts') is null
     or to_regclass('public.product_suppliers') is null
     or to_regclass('public.company_members') is null
     or to_regclass('public.supplier_contacts') is null then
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
end $$;

alter table public.customer_contacts
  add column email text,
  add constraint customer_contacts_email_length_check
    check (email is null or length(email) <= 254);

alter table public.normalized_customers
  add column payment_terms text,
  add column memo text,
  add column business_type text,
  add column business_item text,
  add column closing_day smallint,
  add column payment_day smallint,
  add constraint normalized_customers_partner_days_check
    check ((closing_day is null or closing_day between 1 and 31)
      and (payment_day is null or payment_day between 1 and 31));

alter table public.product_suppliers
  add column business_type text,
  add column business_item text,
  add column closing_day smallint,
  add column payment_day smallint,
  add column bank_name text,
  add column bank_account_last4 text,
  add column assigned_staff_member_id uuid,
  add constraint product_suppliers_partner_days_check
    check ((closing_day is null or closing_day between 1 and 31)
      and (payment_day is null or payment_day between 1 and 31)),
  add constraint product_suppliers_bank_last4_check
    check (bank_account_last4 is null or bank_account_last4 ~ '^[0-9]{4}$'),
  add constraint product_suppliers_assigned_staff_fk
    foreign key (company_id, assigned_staff_member_id)
    references public.company_members(company_id, id)
    on delete set null (assigned_staff_member_id);

commit;
