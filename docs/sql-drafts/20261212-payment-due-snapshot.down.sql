-- Draft rollback. Refuse to erase captured history.
begin;
lock table public.business_documents in share row exclusive mode;
do $$ begin
  if exists(select 1 from public.business_documents where payment_due_rule_snapshot is not null or payment_due_date is not null)
    then raise exception 'payment_due_snapshot_down_refused'; end if;
end $$;
drop trigger snapshot_business_document_payment_due on public.business_documents;
drop function public.snapshot_business_document_payment_due();
alter table public.business_documents
  drop constraint business_documents_payment_due_shape,
  drop column payment_due_date,
  drop column payment_due_rule_snapshot;
commit;
