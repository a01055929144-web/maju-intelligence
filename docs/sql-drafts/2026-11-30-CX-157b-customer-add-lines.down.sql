-- CX-157b DOWN. CX-157 down보다 먼저 실행한다. 고객사 직접 추가 이력(변경 이력·멱등 기록)이 있으면 거부하고,
-- 폐기하려면 같은 트랜잭션에서 `set local cx157.discard_history_confirmed = 'yes'`를 먼저 실행한다(대표 확인 + audit log).
begin;
set local lock_timeout = '3s';
do $$ begin
  if to_regprocedure('public.customer_add_store_order_lines_v1(uuid,uuid,integer,jsonb,uuid,uuid,text)') is null then raise exception 'cx157b_not_applied'; end if;
  if coalesce(current_setting('cx157.discard_history_confirmed', true), '') <> 'yes' and (
    exists(select 1 from public.store_order_change_events where kind = 'customer_added')
    or exists(select 1 from public.store_order_request_results where scope = 'customer_add'))
  then raise exception 'cx157b_down_refused_history_exists'; end if;
end $$;
drop function public.customer_add_store_order_lines_v1(uuid, uuid, integer, jsonb, uuid, uuid, text);
delete from public.store_order_change_events where kind = 'customer_added';
delete from public.store_order_request_results where scope = 'customer_add';
alter table public.store_order_change_events drop constraint store_order_change_events_kind_check;
alter table public.store_order_change_events add constraint store_order_change_events_kind_check
  check (kind in ('created','merged','edited','reopened'));
notify pgrst, 'reload schema';
commit;
