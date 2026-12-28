-- 12/28 대표: "고객사 범위·관리는 관리자 페이지에서". 회사별 기능 묶음(lib/feature-profiles.ts)을 관리자가
-- 화면에서 켜고 끄도록 저장하는 표. Draft only; do not run without DB approval.
-- 기존 행 변화 없음. 새 표 1개. 서비스 키로만 접근(RLS 켜고 정책 없음).
begin;
set local lock_timeout = '3s';
set local statement_timeout = '20s';

create table if not exists public.company_feature_profiles (
  company_id uuid primary key references public.companies(id) on delete cascade,
  -- 물려받는 묶음. money는 돈(입금·정산·전표) — 대표 승인 뒤에만.
  groups text[] not null default '{}'::text[]
    check (groups <@ array['sales','pricing','store','delivery','admin','money']::text[]),
  -- 기준 회사(다른 회사가 이 회사가 켠 스위치를 물려받음). 한 곳만.
  is_reference boolean not null default false,
  money_approved_note text check (money_approved_note is null or char_length(money_approved_note) <= 200),
  updated_by text,
  updated_at timestamptz not null default now(),
  check (not (is_reference and cardinality(groups) > 0)),
  check (not ('money' = any(groups)) or money_approved_note is not null)
);
create unique index if not exists company_feature_profiles_one_reference
  on public.company_feature_profiles ((true)) where is_reference;
alter table public.company_feature_profiles enable row level security;
revoke all on table public.company_feature_profiles from anon, authenticated;

commit;
