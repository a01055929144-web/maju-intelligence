-- DRAFT ONLY: standalone cancellation part of CX-62 (#1015), prerequisite for #1470.
-- Do not apply with the full 2026-11-17 CX-62 receipt SQL; they own the same objects.
-- No receipt RPC, identity snapshot, order core, backfill, or financial reversal.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $$ begin
  if to_regclass('public.store_orders') is null
    or to_regclass('public.business_documents') is null
    or to_regclass('public.business_document_lines') is null then
    raise exception 'cx62_cancel_dependencies_missing';
  end if;
  if to_regprocedure('public.remove_cancelled_order_sale_draft()') is not null
    or exists(select 1 from pg_trigger where tgrelid='public.store_orders'::regclass
      and tgname='remove_cancelled_order_sale_draft') then
    raise exception 'cx62_cancel_already_present_review_required';
  end if;
end $$;

create function public.remove_cancelled_order_sale_draft()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  d public.business_documents%rowtype;
begin
  if old.company_id is distinct from new.company_id or old.customer_id is distinct from new.customer_id
    or old.id is distinct from new.id then
    raise exception 'order_cancel_document_link_conflict';
  end if;
  -- Lock before checking status: a concurrent confirmation must not leave a cancelled
  -- order paired with a confirmed sale. Company and both source identifiers must agree.
  for d in select * from public.business_documents
    where company_id=new.company_id and document_type='sale' and source_type='order'
      and (source_id=new.id or source_key='order:' || new.id)
    order by id for update
  loop
    if d.source_id is distinct from new.id or d.source_key is distinct from 'order:' || new.id
      or d.customer_id is distinct from new.customer_id then
      raise exception 'order_cancel_document_link_conflict';
    end if;
    if d.status is distinct from 'draft' then
      raise exception 'order_cancel_document_requires_reversal';
    end if;
    delete from public.business_document_lines
      where company_id=new.company_id and document_id=d.id;
    delete from public.business_documents
      where company_id=new.company_id and id=d.id and status='draft';
    if not found then raise exception 'order_cancel_document_link_conflict'; end if;
  end loop;
  return new;
end $$;
revoke all on function public.remove_cancelled_order_sale_draft() from public, anon, authenticated, service_role;
create trigger remove_cancelled_order_sale_draft
  after update of status on public.store_orders for each row
  when (old.status in ('submitted','received') and new.status='cancelled')
  execute function public.remove_cancelled_order_sale_draft();

notify pgrst, 'reload schema';
commit;
