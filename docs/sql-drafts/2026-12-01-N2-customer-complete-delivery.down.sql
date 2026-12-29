-- N2 DOWN. 수동 배송 완료 이력(변경 이력·멱등 기록)이 있으면 거부, 폐기하려면 같은 트랜잭션에서
-- `set local cx157.discard_history_confirmed = 'yes'`(대표 확인 + audit log). 이미 delivered 로 바뀐 주문 상태는 되돌리지 않는다(주문 데이터 보존).
begin;
set local lock_timeout = '3s';
lock table public.store_order_change_events in access exclusive mode;
do $$ begin
  if to_regprocedure('public.customer_complete_store_order_v1(uuid,uuid,integer,text,timestamptz,uuid,uuid,text)') is null then raise exception 'n2_not_applied'; end if;
  if coalesce(current_setting('cx157.discard_history_confirmed', true), '') <> 'yes' and (
    exists(select 1 from public.store_order_change_events where kind = 'manual_delivery_completed')
    or exists(select 1 from public.store_order_request_results where scope = 'manual_complete'))
  then raise exception 'n2_down_refused_history_exists'; end if;
end $$;
drop function public.customer_complete_store_order_v1(uuid, uuid, integer, text, timestamptz, uuid, uuid, text);
delete from public.store_order_change_events where kind = 'manual_delivery_completed';
delete from public.store_order_request_results where scope = 'manual_complete';
alter table public.store_order_change_events drop constraint store_order_change_events_kind_check;
alter table public.store_order_change_events add constraint store_order_change_events_kind_check
  check (kind in ('created','merged','edited','reopened','customer_added'));
notify pgrst, 'reload schema';
commit;
