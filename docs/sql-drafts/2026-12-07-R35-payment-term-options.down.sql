-- 되돌리기(초안). 선택지와 거래처에 저장한 결제 조건이 지워진다.
begin;
drop trigger if exists seed_company_payment_terms on public.companies;
drop function if exists public.seed_company_payment_terms();
alter table public.normalized_customers
  drop constraint if exists normalized_customers_payment_term_fk,
  drop column if exists payment_term_id;
drop table if exists public.company_payment_terms;
commit;
