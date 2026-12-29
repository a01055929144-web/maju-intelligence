-- R23-b DRAFT ONLY (11/08 Stage D 02 초안을 CX-157 적용 후 구조 기준으로 다시 정리). 운영 적용 금지: 대표 승인 문구 + audit log 같은 트랜잭션.
-- 목적: 확인 주문 → 코스 → 기사 연결(#1534·#1517)이 읽는 store_orders.delivery_*_snapshot 칸을 만들고, 주문 생성과 같은 트랜잭션에서 채운다.
--  - 기록 위치는 한 곳: store_orders BEFORE INSERT 트리거. 새 주문 엔진·CX-157 래퍼·링크/카탈로그/계정 입구 어느 경로로 만들어져도 같은 규칙으로 채운다.
--  - 합치기·수정·CX-157b 고객사 추가는 기존 주문 행을 그대로 쓰므로 스냅샷을 건드리지 않는다(최초 주문 기준 유지, 11/08 결정: 거래처 주소가 바뀌어도 주문 스냅샷 불변).
--    합치기 때 임시 주문이 만들어졌다 지워져도 남는 주문은 원래 스냅샷 그대로.
--  - 출처: normalized_customers(거래처명·배송 주소·상세 주소), store_profiles(적치 위치 access_note·배송 연락처 delivery_contact_phone, 그 주문의 매장 계정 우선).
--  - 거래처명·배송 주소 중 하나라도 비어 있으면 5칸 모두 NULL(스냅샷 없는 주문 = 자동 배차 금지, "주소 확인 필요").
--  - 한 번 채워진 스냅샷은 바뀌지 않는다(가드 트리거). 기존 주문 자동 backfill 없음 — 미래 배송일 열린 주문 1회 채우기는 별도 SQL(2026-11-30-R23b-delivery-snapshot-backfill.sql).
begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';

do $$ begin
  if to_regclass('public.store_orders') is null or to_regclass('public.normalized_customers') is null
    or to_regclass('public.store_accounts') is null or to_regclass('public.store_profiles') is null
    or to_regprocedure('public.cx157_cutoff_passed(uuid,uuid,date)') is null
  then raise exception 'r23b_dependencies_required'; end if;
  if to_regprocedure('public.r23b_delivery_snapshot_source(uuid,uuid,uuid)') is not null then raise exception 'r23b_already_applied'; end if;
end $$;

alter table public.store_orders add column if not exists delivery_customer_name_snapshot text;
alter table public.store_orders add column if not exists delivery_address_snapshot text;
alter table public.store_orders add column if not exists delivery_address_detail_snapshot text;
alter table public.store_orders add column if not exists delivery_recipient_phone_snapshot text;
alter table public.store_orders add column if not exists delivery_loading_position_snapshot text;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.store_orders'::regclass and conname = 'store_orders_delivery_snapshot_complete_check') then
    alter table public.store_orders add constraint store_orders_delivery_snapshot_complete_check check (
      (delivery_customer_name_snapshot is null and delivery_address_snapshot is null and delivery_address_detail_snapshot is null
        and delivery_recipient_phone_snapshot is null and delivery_loading_position_snapshot is null)
      or (nullif(btrim(delivery_customer_name_snapshot), '') is not null and nullif(btrim(delivery_address_snapshot), '') is not null));
  end if;
end $$;

create or replace function public.guard_store_order_delivery_snapshot_02() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.delivery_customer_name_snapshot is not null
    and row(new.delivery_customer_name_snapshot, new.delivery_address_snapshot, new.delivery_address_detail_snapshot,
      new.delivery_recipient_phone_snapshot, new.delivery_loading_position_snapshot)
    is distinct from row(old.delivery_customer_name_snapshot, old.delivery_address_snapshot, old.delivery_address_detail_snapshot,
      old.delivery_recipient_phone_snapshot, old.delivery_loading_position_snapshot)
  then raise exception 'store_order_delivery_snapshot_immutable'; end if;
  return new;
end $$;
revoke all on function public.guard_store_order_delivery_snapshot_02() from public;
drop trigger if exists store_orders_delivery_snapshot_immutable_02 on public.store_orders;
create trigger store_orders_delivery_snapshot_immutable_02
  before update of delivery_customer_name_snapshot, delivery_address_snapshot, delivery_address_detail_snapshot,
    delivery_recipient_phone_snapshot, delivery_loading_position_snapshot
  on public.store_orders for each row execute function public.guard_store_order_delivery_snapshot_02();

create index if not exists store_orders_delivery_snapshot_candidates_02_idx
  on public.store_orders(company_id, delivery_date, customer_id, id)
  where status in ('submitted', 'received', 'in_delivery') and delivery_customer_name_snapshot is not null and delivery_address_snapshot is not null;

-- 스냅샷 출처 한 곳. 거래처명·배송 주소가 없으면 0행(= 스냅샷 없음). 연락처·적치 위치는 비어 있으면 NULL.
create function public.r23b_delivery_snapshot_source(p_company uuid, p_customer uuid, p_account uuid)
returns table(customer_name text, address text, address_detail text, phone text, loading_position text)
language sql stable security definer set search_path = '' as $$
  select pg_catalog.btrim(n.customer_name), pg_catalog.btrim(n.delivery_base_address),
         nullif(pg_catalog.btrim(coalesce(n.delivery_address_detail, '')), ''),
         nullif(pg_catalog.btrim(coalesce(p.delivery_contact_phone, '')), ''),
         nullif(pg_catalog.btrim(coalesce(p.access_note, '')), '')
  from public.normalized_customers n
  left join lateral (
    select sp.delivery_contact_phone, sp.access_note
    from public.store_accounts a join public.store_profiles sp on sp.id = a.store_profile_id
    where a.company_id = p_company and a.customer_id = p_customer and a.status = 'active'
    order by (a.id = p_account) desc, a.id limit 1) p on true
  where n.company_id = p_company and n.id = p_customer
    and nullif(pg_catalog.btrim(coalesce(n.customer_name, '')), '') is not null
    and nullif(pg_catalog.btrim(coalesce(n.delivery_base_address, '')), '') is not null
$$;
revoke all on function public.r23b_delivery_snapshot_source(uuid, uuid, uuid) from public, anon, authenticated, service_role;

-- 주문이 만들어지는 같은 트랜잭션에서 채운다. 이미 값을 가지고 들어온 행(예: 배송지 스냅샷 입구)은 그대로 둔다.
create function public.r23b_stamp_store_order_delivery_snapshot() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s record;
begin
  if new.delivery_customer_name_snapshot is not null or new.delivery_address_snapshot is not null then return new; end if;
  select * into s from public.r23b_delivery_snapshot_source(new.company_id, new.customer_id, new.store_account_id);
  if found then
    new.delivery_customer_name_snapshot := s.customer_name; new.delivery_address_snapshot := s.address;
    new.delivery_address_detail_snapshot := s.address_detail; new.delivery_recipient_phone_snapshot := s.phone;
    new.delivery_loading_position_snapshot := s.loading_position;
  end if;
  return new;
end $$;
revoke all on function public.r23b_stamp_store_order_delivery_snapshot() from public, anon, authenticated, service_role;
create trigger store_orders_r23b_stamp_delivery_snapshot before insert on public.store_orders
  for each row execute function public.r23b_stamp_store_order_delivery_snapshot();

notify pgrst, 'reload schema';
commit;
