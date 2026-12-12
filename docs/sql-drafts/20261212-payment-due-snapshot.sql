-- Draft only. Apply only after DB review and explicit operating approval.
-- Captures the company default or store override when a sale document is confirmed.
begin;

do $$ begin
  if exists (
    select 1 from public.store_order_settings where payment_due_rule is not null
      and payment_due_rule not in ('7일', '15일', '월말')
    union all
    select 1 from public.store_order_customer_rules where payment_due_rule is not null
      and payment_due_rule not in ('7일', '15일', '월말')
  ) then raise exception 'unsupported_payment_due_rule_exists'; end if;
end $$;

alter table public.business_documents
  add column payment_due_rule_snapshot text,
  add column payment_due_date date,
  add constraint business_documents_payment_due_shape check (
    (payment_due_rule_snapshot is null and payment_due_date is null)
    or (payment_due_rule_snapshot is not null
      and payment_due_rule_snapshot in ('7일', '15일', '월말')
      and payment_due_date is not null)
  );

create function public.snapshot_business_document_payment_due()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare v_rule text;
begin
  if old.status = 'draft' and new.status = 'confirmed' and old.confirmed_at is null
    and new.document_type = 'sale' and new.customer_id is not null then
    select coalesce(r.payment_due_rule, s.payment_due_rule) into v_rule
    from public.store_order_settings s
    left join public.store_order_customer_rules r
      on r.company_id = s.company_id and r.customer_id = new.customer_id
    where s.company_id = new.company_id;
    if v_rule not in ('7일', '15일', '월말') then
      raise exception 'unsupported_payment_due_rule';
    end if;
    new.payment_due_rule_snapshot := v_rule;
    new.payment_due_date := case v_rule
      when '7일' then new.document_date + 7
      when '15일' then new.document_date + 15
      when '월말' then (date_trunc('month', new.document_date) + interval '1 month - 1 day')::date
    end;
  end if;
  return new;
end $$;
revoke all on function public.snapshot_business_document_payment_due() from public, anon, authenticated;
grant execute on function public.snapshot_business_document_payment_due() to service_role;

create trigger snapshot_business_document_payment_due
  before update of status on public.business_documents
  for each row execute function public.snapshot_business_document_payment_due();

commit;
