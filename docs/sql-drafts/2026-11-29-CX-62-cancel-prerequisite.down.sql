-- DRAFT ONLY: disable/remove CX-154 cancellation RPC first; no data restoration.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
lock table public.store_orders, public.business_documents in share row exclusive mode;
do $$ begin
  if to_regprocedure('public.cancel_customer_store_order(uuid,uuid,integer,text,uuid,uuid,text)') is not null then
    raise exception 'cx62_cancel_down_refused_active_cancel_rpc';
  end if;
  if exists(select 1 from public.business_documents
    where source_type='order' and document_type='sale' and status='draft') then
    raise exception 'cx62_cancel_down_refused_open_order_drafts';
  end if;
end $$;
drop trigger remove_cancelled_order_sale_draft on public.store_orders;
drop function public.remove_cancelled_order_sale_draft();
notify pgrst, 'reload schema';
commit;
