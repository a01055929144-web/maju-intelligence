-- 되돌리기(초안). 저장된 결제 조건 값은 지워진다.
begin;
alter table public.normalized_customers drop column if exists payment_terms;
commit;
