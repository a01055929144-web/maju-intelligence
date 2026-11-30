-- R23-b 백필 DRAFT ONLY (별도 대표 승인 · 1회). 위 스냅샷 SQL(2026-11-30-R23b-delivery-snapshot.sql)이 먼저 적용돼 있어야 한다.
-- 대상: 배송일이 오늘(KST) 이후인 열린 주문(submitted·received) 중 스냅샷이 아직 없는 것만. 지난 배송일·배송 중·완료·취소 주문은 건드리지 않는다.
-- 값은 지금 시점의 거래처 주소·매장 프로필(생성 시점 값이 아님) — 이 점을 승인 문구와 audit log 에 남긴다. 거래처명·주소가 비어 있는 주문은 채우지 않는다(주소 확인 필요 유지).
-- 같은 트랜잭션에서 audit log 한 줄(건수·주문 id 목록)을 남긴다. 되돌리기: 2026-11-30-R23b-delivery-snapshot-backfill.down.sql
begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';

do $$ begin
  if to_regprocedure('public.r23b_delivery_snapshot_source(uuid,uuid,uuid)') is null then raise exception 'r23b_snapshot_not_applied'; end if;
  if to_regclass('public.admin_audit_logs') is null then raise exception 'r23b_audit_table_required'; end if;
end $$;

with candidates as (
  select o.id, s.customer_name, s.address, s.address_detail, s.phone, s.loading_position
  from public.store_orders o
  cross join lateral public.r23b_delivery_snapshot_source(o.company_id, o.customer_id, o.store_account_id) s
  where o.status in ('submitted', 'received')
    and o.delivery_date >= (pg_catalog.clock_timestamp() at time zone 'Asia/Seoul')::date
    and o.delivery_customer_name_snapshot is null and o.delivery_address_snapshot is null
), filled as (
  update public.store_orders o set
    delivery_customer_name_snapshot = c.customer_name, delivery_address_snapshot = c.address,
    delivery_address_detail_snapshot = c.address_detail, delivery_recipient_phone_snapshot = c.phone,
    delivery_loading_position_snapshot = c.loading_position
  from candidates c where o.id = c.id
  returning o.id
)
insert into public.admin_audit_logs(action, target_type, metadata)
select 'r23b_delivery_snapshot_backfill', 'store_orders',
  pg_catalog.jsonb_build_object('count', count(*), 'orderIds', coalesce(pg_catalog.jsonb_agg(id order by id), '[]'::jsonb),
    'source', 'current customer address and store profile at apply time', 'futureOpenOrdersOnly', true)
from filled;

commit;
