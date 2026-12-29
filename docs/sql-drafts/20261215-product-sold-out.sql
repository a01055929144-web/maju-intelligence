-- 상품 품절 표시(2026-12-15 대표 결정). Draft only; do not run without DB approval.
-- sold_out_at 이 있으면 품절(값 = 품절로 바꾼 시각), null 이면 판매 중.
-- 매장 화면은 품절 품목을 담지 못하게 하고, 주문 접수 API가 제출 직전에 다시 확인한다(주문 함수는 바꾸지 않음).
begin;
set local lock_timeout = '3s';
set local statement_timeout = '20s';

alter table public.product_catalog add column if not exists sold_out_at timestamptz;
comment on column public.product_catalog.sold_out_at is '품절로 표시한 시각. null = 판매 중. 매장 담기·새 주문 수량 증가를 막는다.';

notify pgrst, 'reload schema';
commit;
