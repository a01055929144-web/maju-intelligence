-- R23-b 백필 DOWN: 백필 audit log 1건(= 단일 적용 회차)에 기록된 주문의 스냅샷만 비운다.
--  - audit 행이 정확히 1건이 아니면 거부(재실행·여러 회차는 어느 목록을 되돌릴지 사람이 정해야 함).
--  - 기록된 주문 중 이미 진행된 것(상태가 submitted·received가 아니거나 배송일이 지난 주문)이 있으면 거부 — 배송지 증거 보존.
--    그래도 비워야 하면 같은 트랜잭션에서 `set local r23b.discard_progressed_confirmed = 'yes'`(대표 확인 + audit log).
--  - 검사와 변경 사이에 다른 트랜잭션이 끼어들지 못하게 store_orders 를 먼저 잠근다.
begin;
set local lock_timeout = '3s';
lock table public.store_orders in access exclusive mode;
do $$
declare v_runs integer; v_ids jsonb;
begin
  select count(*) into v_runs from public.admin_audit_logs where action = 'r23b_delivery_snapshot_backfill';
  if v_runs <> 1 then raise exception 'r23b_backfill_down_requires_single_run: %', v_runs; end if;
  select metadata->'orderIds' into v_ids from public.admin_audit_logs where action = 'r23b_delivery_snapshot_backfill';
  if coalesce(current_setting('r23b.discard_progressed_confirmed', true), '') <> 'yes' and exists(
    select 1 from public.store_orders o
    where o.id in (select pg_catalog.jsonb_array_elements_text(v_ids)::uuid)
      and (o.status not in ('submitted', 'received') or o.delivery_date < (pg_catalog.clock_timestamp() at time zone 'Asia/Seoul')::date))
  then raise exception 'r23b_backfill_down_refused_progressed_orders'; end if;
end $$;
alter table public.store_orders disable trigger store_orders_delivery_snapshot_immutable_02;
update public.store_orders set delivery_customer_name_snapshot = null, delivery_address_snapshot = null, delivery_address_detail_snapshot = null,
  delivery_recipient_phone_snapshot = null, delivery_loading_position_snapshot = null
where id in (select pg_catalog.jsonb_array_elements_text(l.metadata->'orderIds')::uuid from public.admin_audit_logs l where l.action = 'r23b_delivery_snapshot_backfill');
alter table public.store_orders enable trigger store_orders_delivery_snapshot_immutable_02;
commit;
