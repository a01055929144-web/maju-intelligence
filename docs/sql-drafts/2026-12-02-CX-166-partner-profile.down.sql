-- CX-166 guarded rollback draft. Refuses to discard profile data.
begin;

-- Lock every writable relation before checking emptiness, so a concurrent writer
-- either commits first and is observed by the guard or waits until rollback ends.
lock table public.customer_contacts,
  public.normalized_customers,
  public.product_suppliers,
  public.supplier_contacts
  in access exclusive mode;

do $$
begin
  if to_regclass('public.supplier_contacts') is not null
     and exists (select 1 from public.supplier_contacts) then
    raise exception 'CX-166 rollback blocked: supplier_contacts contains rows';
  end if;
  if exists (
    select 1 from public.customer_contacts where email is not null
  ) or exists (
    select 1 from public.normalized_customers
    where payment_terms is not null or memo is not null or business_type is not null
       or business_item is not null or closing_day is not null or payment_day is not null
  ) or exists (
    select 1 from public.product_suppliers
    where business_type is not null or business_item is not null or closing_day is not null
       or payment_day is not null or bank_name is not null or bank_account_last4 is not null
       or assigned_staff_member_id is not null
  ) then
    raise exception 'CX-166 rollback blocked: new profile columns contain data';
  end if;
end $$;

drop table if exists public.supplier_contacts;

alter table public.customer_contacts
  drop constraint if exists customer_contacts_email_length_check,
  drop column if exists email;

alter table public.normalized_customers
  drop constraint if exists normalized_customers_partner_days_check,
  drop column if exists payment_terms,
  drop column if exists memo,
  drop column if exists business_type,
  drop column if exists business_item,
  drop column if exists closing_day,
  drop column if exists payment_day;

alter table public.product_suppliers
  drop constraint if exists product_suppliers_assigned_staff_fk,
  drop constraint if exists product_suppliers_bank_last4_check,
  drop constraint if exists product_suppliers_partner_days_check,
  drop column if exists business_type,
  drop column if exists business_item,
  drop column if exists closing_day,
  drop column if exists payment_day,
  drop column if exists bank_name,
  drop column if exists bank_account_last4,
  drop column if exists assigned_staff_member_id;

commit;
