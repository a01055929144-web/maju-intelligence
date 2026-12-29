-- 회사 짧은 영업 링크(/c/<이름>)·로고·회사 자료함(영업 표지·회사소개서·기타 서류). Draft only; do not run without DB approval.
-- 기존 행 값 변화 없음. 칸 2개 + 새 표 1개.
begin;
set local lock_timeout = '5s';

alter table public.companies add column if not exists sales_link_slug text;
alter table public.companies drop constraint if exists companies_sales_link_slug_format;
alter table public.companies add constraint companies_sales_link_slug_format
  check (sales_link_slug is null or sales_link_slug ~ '^[a-z0-9][a-z0-9-]{1,19}$');
create unique index if not exists companies_sales_link_slug_key
  on public.companies (sales_link_slug) where sales_link_slug is not null;

alter table public.company_profiles add column if not exists logo_path text;

-- 회사 자료함: 회사가 올려 두고 인쇄·내려받기·공유하는 파일. 서비스 키로만 접근(RLS 켜고 정책 없음).
create table if not exists public.company_documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  kind text not null default 'other' check (kind in ('sales_flyer', 'company_intro', 'other')),
  title text not null check (char_length(btrim(title)) between 1 and 60),
  storage_path text not null check (storage_path like company_id::text || '/documents/%'),
  content_type text not null check (content_type in ('application/pdf', 'image/png', 'image/jpeg')),
  size_bytes integer not null check (size_bytes between 1 and 20971520),
  created_by text,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists company_documents_company_idx
  on public.company_documents (company_id, created_at desc) where deleted_at is null;
alter table public.company_documents enable row level security;
revoke all on table public.company_documents from anon, authenticated;

commit;
