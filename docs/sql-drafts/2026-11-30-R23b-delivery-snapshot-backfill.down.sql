-- R23-b 백필 DOWN: 백필 audit log 에 남은 주문 id 에 한해 스냅샷을 비운다(그 사이 값이 바뀌지 않은 행은 불변 가드 때문에 가드를 잠시 끈다).
-- 백필 뒤 정상 주문 흐름으로 만들어진 스냅샷은 id 목록에 없으므로 건드리지 않는다.
begin;
set local lock_timeout = '3s';
do $$ begin
  if not exists(select 1 from public.admin_audit_logs where action = 'r23b_delivery_snapshot_backfill') then raise exception 'r23b_backfill_not_recorded'; end if;
end $$;
alter table public.store_orders disable trigger store_orders_delivery_snapshot_immutable_02;
update public.store_orders set delivery_customer_name_snapshot = null, delivery_address_snapshot = null, delivery_address_detail_snapshot = null,
  delivery_recipient_phone_snapshot = null, delivery_loading_position_snapshot = null
where id in (select pg_catalog.jsonb_array_elements_text(l.metadata->'orderIds')::uuid from public.admin_audit_logs l where l.action = 'r23b_delivery_snapshot_backfill');
alter table public.store_orders enable trigger store_orders_delivery_snapshot_immutable_02;
commit;
