-- 리드 업종 카카오 기준 보정(2026-12-14 대표 결정: 카카오 > 인허가). Draft only; do not run without DB approval.
-- 1) 리드에 "카카오 업종 확인 시각" 칸: 한 번 확인한 리드는 다시 카카오를 부르지 않는다.
-- 2) 업종을 바꾸기 전 값을 보관하는 표: 되돌리기(down)용. 리드당 한 번만(최초 값) 남긴다.
begin;
set local lock_timeout = '5s';

alter table public.business_permit_leads
  add column if not exists kakao_industry_checked_at timestamptz;

create table if not exists public.lead_industry_backup_20261215 (
  lead_id uuid primary key references public.business_permit_leads(id) on delete cascade,
  company_id uuid not null,
  industry_primary text,
  industry_tags text[],
  is_target_industry boolean,
  kakao_place_url text,
  kakao_category_name text,
  reason text not null check (reason in ('reclassify', 'kakao_match')),
  backed_up_at timestamptz not null default now()
);
create index if not exists lead_industry_backup_20261215_company_idx on public.lead_industry_backup_20261215(company_id);
alter table public.lead_industry_backup_20261215 enable row level security;
revoke all on public.lead_industry_backup_20261215 from anon, authenticated;

commit;
