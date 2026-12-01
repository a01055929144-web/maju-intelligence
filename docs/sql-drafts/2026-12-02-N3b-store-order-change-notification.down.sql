-- Stop the change producer; existing notification rows remain intact.
begin;
set local lock_timeout='3s'; set local statement_timeout='30s';
drop trigger notify_company_store_order_change_n3b on public.store_order_change_events;
drop function public.notify_company_store_order_change_n3b();
commit;
