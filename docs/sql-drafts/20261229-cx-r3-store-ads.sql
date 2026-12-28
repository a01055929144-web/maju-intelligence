-- Draft only. Region inventory is private to the service until explicitly approved.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';
create table public.ad_region_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  districts text[] not null check (cardinality(districts)>0 and array_position(districts,null) is null and not (''=any(districts))),
  dong_pairs text[] not null default '{}',
  all_dongs boolean not null default false,
  company_ids uuid[] not null default '{}' check (array_position(company_ids,null) is null),
  created_at timestamptz not null default now(),
  check ((all_dongs and cardinality(dong_pairs)=0) or
    (not all_dongs and cardinality(dong_pairs)>0 and array_position(dong_pairs,null) is null and not (''=any(dong_pairs))))
);
create table public.ad_store_benefits (
  id uuid primary key default gen_random_uuid(),
  region_group_id uuid not null references public.ad_region_groups(id),
  title text not null check (btrim(title)<>''),
  partner_label text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at>starts_at),
  unit_fee_krw integer not null check (unit_fee_krw>=0),
  enabled boolean not null default false,
  approved_at timestamptz,
  approved_by uuid,
  created_at timestamptz not null default now(),
  check ((approved_at is null)=(approved_by is null)),
  check (not enabled or approved_at is not null)
);
create table public.ad_store_events (
  benefit_id uuid not null references public.ad_store_benefits(id),
  company_id uuid not null,
  store_profile_id uuid not null,
  kind text not null check (kind in ('impression','click','consultation')),
  event_key uuid not null,
  occurred_at timestamptz not null default now(),
  primary key (benefit_id,company_id,store_profile_id,kind,event_key)
);
-- 기간별 노출·누름·상담 집계(상담 건당 과금 정산)용.
create index ad_store_events_benefit_kind_time on public.ad_store_events(benefit_id, kind, occurred_at);
create unique index ad_single_consultation on public.ad_store_events(benefit_id,company_id,store_profile_id) where kind='consultation';
alter table public.ad_region_groups enable row level security;
alter table public.ad_store_benefits enable row level security;
alter table public.ad_store_events enable row level security;
revoke all on public.ad_region_groups, public.ad_store_benefits, public.ad_store_events from public, anon, authenticated;
commit;
