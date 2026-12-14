-- 회사 짧은 영업 링크(/c/<이름>)·로고·영업 표지. Draft only; do not run without DB approval.
-- 칸 3개 추가만(기존 행 값 변화 없음, 모두 null 허용).
begin;
set local lock_timeout = '5s';

alter table public.companies add column if not exists sales_link_slug text;
alter table public.companies drop constraint if exists companies_sales_link_slug_format;
alter table public.companies add constraint companies_sales_link_slug_format
  check (sales_link_slug is null or sales_link_slug ~ '^[a-z0-9][a-z0-9-]{2,19}$');
create unique index if not exists companies_sales_link_slug_key
  on public.companies (sales_link_slug) where sales_link_slug is not null;

alter table public.company_profiles add column if not exists logo_path text;
alter table public.company_profiles add column if not exists sales_flyer_path text;

commit;
