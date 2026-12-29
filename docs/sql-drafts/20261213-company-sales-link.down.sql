-- Turn COMPANY_SALES_LINK off first. Stores already waiting stay 'needs_review' and can still be approved.
begin;
drop trigger if exists store_account_public_signup_review on public.store_accounts;
drop function if exists public.store_account_public_signup_review_v1();
alter table public.companies drop column if exists public_signup_needs_review;
commit;
