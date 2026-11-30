-- Stop the centralized producer; existing notification rows remain intact.
begin;
drop trigger notify_company_store_order_n3 on public.store_order_change_events;
drop function public.notify_company_store_order_n3();
commit;
