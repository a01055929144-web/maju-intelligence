-- 되돌리기: 짧은 링크 이름·로고·영업 표지 경로 칸 삭제(올린 파일 자체는 저장소에 남음). 옛 /s/co-… 링크는 영향 없음.
begin;
set local lock_timeout = '5s';
drop index if exists public.companies_sales_link_slug_key;
alter table public.companies drop constraint if exists companies_sales_link_slug_format;
alter table public.companies drop column if exists sales_link_slug;
alter table public.company_profiles drop column if exists logo_path;
alter table public.company_profiles drop column if exists sales_flyer_path;
commit;
