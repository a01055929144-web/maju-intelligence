-- CX-164 DOWN. 기사 완료 기록이 있으면 거부, 폐기하려면 같은 트랜잭션에서
-- `set local cx164.discard_history_confirmed = 'yes'`(대표 확인 + audit log). 이미 delivered 로 바뀐 주문 상태는 되돌리지 않는다(주문 데이터 보존).
begin;
set local lock_timeout = '3s';
lock table public.store_order_change_events in access exclusive mode;
do $$ begin
  if to_regprocedure('public.complete_store_order_delivery_09(uuid,uuid,date,uuid[],jsonb,timestamptz,text,uuid,uuid,uuid[])') is null then raise exception 'cx164_not_applied'; end if;
  if coalesce(current_setting('cx164.discard_history_confirmed', true), '') <> 'yes' and (
    exists(select 1 from public.store_order_delivery_completions_09)
    or exists(select 1 from public.store_order_change_events where kind = 'driver_delivery_completed'))
  then raise exception 'cx164_down_refused_history_exists'; end if;
end $$;
drop function public.complete_store_order_delivery_09(uuid, uuid, date, uuid[], jsonb, timestamptz, text, uuid, uuid, uuid[]);
drop table public.store_order_delivery_completion_attachments_09;
drop table public.store_order_delivery_completion_orders_09;
drop table public.store_order_delivery_completions_09;
drop index public.customer_attachments_delivery_09_scope_uq;
delete from public.store_order_change_events where kind = 'driver_delivery_completed';
alter table public.store_order_change_events drop constraint store_order_change_events_kind_check;
alter table public.store_order_change_events add constraint store_order_change_events_kind_check
  check (kind in ('created','merged','edited','reopened','customer_added','manual_delivery_completed'));
notify pgrst, 'reload schema';
commit;
