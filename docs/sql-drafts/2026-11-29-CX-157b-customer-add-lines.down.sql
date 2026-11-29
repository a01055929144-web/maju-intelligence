-- CX-157b DOWN. 고객사 직접 추가 이력(customer_added)은 사라진다(주문·줄은 그대로).
begin;
set local lock_timeout = '3s';
drop function public.customer_add_store_order_lines_v1(uuid, uuid, integer, jsonb, uuid, uuid, text);
delete from public.store_order_change_events where kind = 'customer_added';
alter table public.store_order_change_events drop constraint store_order_change_events_kind_check;
alter table public.store_order_change_events add constraint store_order_change_events_kind_check
  check (kind in ('created','merged','edited','reopened'));
notify pgrst, 'reload schema';
commit;
