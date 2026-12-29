-- down: 20261229-administrative-dong.sql (칸·색인 삭제, 다른 데이터 영향 없음)
begin;
set local lock_timeout = '3s';
drop index if exists public.business_permit_leads_company_dong_idx;
drop index if exists public.normalized_customers_company_dong_idx;
alter table public.business_permit_leads drop column if exists administrative_dong;
alter table public.normalized_customers drop column if exists administrative_dong;
alter table public.store_profiles drop column if exists administrative_dong;
commit;
