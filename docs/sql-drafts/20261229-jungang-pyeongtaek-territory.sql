-- 12/29 11:24 대표: 중앙식자재유통 배송 권역 평택시, 배송 요일 월~토. 거래처를 권역에 연결.
-- 운영 데이터 변경(스키마 변화 없음). 대상 회사 1곳만. 제이에스리테일 기본값과 같은 주문 설정.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

insert into public.delivery_territories (id, company_id, name, is_active)
values ('0b880a86-4000-4000-8000-000000000001', 'b880a864-621f-4b9c-8b1d-5dab71cae51b', '평택시', true)
on conflict (id) do nothing;

insert into public.delivery_territory_areas (company_id, territory_id, administrative_area)
values ('b880a864-621f-4b9c-8b1d-5dab71cae51b', '0b880a86-4000-4000-8000-000000000001', '경기도 평택시')
on conflict do nothing;

-- 1=월 … 6=토 (0=일)
insert into public.store_order_territory_rules (company_id, territory_id, delivery_weekdays, cutoff_days_before, cutoff_time, minimum_amount, minimum_policy)
values ('b880a864-621f-4b9c-8b1d-5dab71cae51b', '0b880a86-4000-4000-8000-000000000001', array[1,2,3,4,5,6]::smallint[], 1, '23:59', 0, 'notice')
on conflict do nothing;

-- 주문 설정은 제이에스리테일(기준 회사) 값 그대로 복사(마감 전날 23:59, 최소 금액 0 안내, 배송비 0, 후불).
insert into public.store_order_settings (company_id, cutoff_days_before, cutoff_time, minimum_amount, minimum_policy, delivery_fee, payment_mode,
  market_price_notice, notice, show_storefront_price_direction, self_order_enabled, auto_confirm_new_stores, reconfirm_policy, late_add_policy)
select 'b880a864-621f-4b9c-8b1d-5dab71cae51b', cutoff_days_before, cutoff_time, minimum_amount, minimum_policy, delivery_fee, payment_mode,
  market_price_notice, notice, show_storefront_price_direction, self_order_enabled, auto_confirm_new_stores, reconfirm_policy, late_add_policy
from public.store_order_settings where company_id = '04ebb7bb-8da0-4723-8211-f2a947939344'
on conflict (company_id) do nothing;

-- 평택 주소 거래처 중 권역이 비어 있는 곳만 연결(이미 다른 권역이면 그대로).
update public.normalized_customers
set delivery_territory_id = '0b880a86-4000-4000-8000-000000000001'
where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b'
  and delivery_territory_id is null
  and address ~ '^(경기|경기도)\s+평택시';

commit;
