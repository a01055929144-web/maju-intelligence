-- CX-166 guarded rollback draft. Run only after the matching up succeeds. Refuses to discard profile data.
begin;

-- Lock every writable relation before checking emptiness, so a concurrent writer
-- either commits first and is observed by the guard or waits until rollback ends.
lock table public.customer_contacts,
  public.normalized_customers,
  public.product_suppliers
  in access exclusive mode;

do $$
begin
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

alter table public.customer_contacts
  drop constraint customer_contacts_email_length_check,
  drop column email;

alter table public.normalized_customers
  drop constraint normalized_customers_partner_days_check,
  drop column payment_terms,
  drop column memo,
  drop column business_type,
  drop column business_item,
  drop column closing_day,
  drop column payment_day;

alter table public.product_suppliers
  drop constraint product_suppliers_assigned_staff_fk,
  drop constraint product_suppliers_bank_last4_check,
  drop constraint product_suppliers_partner_days_check,
  drop column business_type,
  drop column business_item,
  drop column closing_day,
  drop column payment_day,
  drop column bank_name,
  drop column bank_account_last4,
  drop column assigned_staff_member_id;

commit;
