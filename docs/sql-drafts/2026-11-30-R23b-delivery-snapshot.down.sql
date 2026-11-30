-- R23-b DOWN. 스냅샷 데이터가 하나라도 있으면 거부(데이터 보존 검토). 폐기하려면 같은 트랜잭션에서
-- `set local r23b.discard_snapshots_confirmed = 'yes'`를 먼저 실행한다(대표 확인 + audit log). 백필을 했다면 백필 down을 먼저 쓴다.
begin;
set local lock_timeout = '3s';
-- 검사와 파괴 사이에 새 주문(트리거로 스냅샷이 채워짐)·백필이 끼어들지 못하게 쓰기를 먼저 막는다. 못 막으면(진행 중 쓰기) 그대로 실패.
lock table public.store_orders in access exclusive mode;
do $$ begin
  if to_regprocedure('public.r23b_delivery_snapshot_source(uuid,uuid,uuid)') is null then raise exception 'r23b_not_applied'; end if;
  if coalesce(current_setting('r23b.discard_snapshots_confirmed', true), '') <> 'yes'
    and exists(select 1 from public.store_orders where delivery_customer_name_snapshot is not null)
  then raise exception 'r23b_down_refused_snapshots_exist'; end if;
end $$;
drop trigger if exists store_orders_r23b_stamp_delivery_snapshot on public.store_orders;
drop function if exists public.r23b_stamp_store_order_delivery_snapshot();
drop function if exists public.r23b_delivery_snapshot_source(uuid, uuid, uuid);
drop index if exists public.store_orders_delivery_snapshot_candidates_02_idx;
drop trigger if exists store_orders_delivery_snapshot_immutable_02 on public.store_orders;
drop function if exists public.guard_store_order_delivery_snapshot_02();
alter table public.store_orders drop constraint if exists store_orders_delivery_snapshot_complete_check;
alter table public.store_orders
  drop column if exists delivery_loading_position_snapshot, drop column if exists delivery_recipient_phone_snapshot,
  drop column if exists delivery_address_detail_snapshot, drop column if exists delivery_address_snapshot,
  drop column if exists delivery_customer_name_snapshot;
notify pgrst, 'reload schema';
commit;
