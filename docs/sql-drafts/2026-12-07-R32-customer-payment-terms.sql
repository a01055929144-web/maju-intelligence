-- R32 FO-5 후속 초안(미적용). 운영 DB에 실행하지 않는다 — 대표 승인 후에만.
-- 목적: 새 매장 확인 화면의 "결제 조건" 선택을 거래처에 저장할 칸.
-- 값 목록(예: 선불·주말 결제·월말 결제)은 대표가 정하기 전이라 우선 자유 글자 40자 이내로 둔다.
begin;
alter table public.normalized_customers
  add column if not exists payment_terms text
  constraint normalized_customers_payment_terms_length check (payment_terms is null or char_length(btrim(payment_terms)) between 1 and 40);
comment on column public.normalized_customers.payment_terms is '거래처 결제 조건(화면 표시·선택용). 입금·원장 계산에는 쓰지 않는다.';
commit;
