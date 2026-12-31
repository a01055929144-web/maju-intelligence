-- 관제탑 검토 완료(12/31 10:4x 운영 롤백 시험 통과: 강남·평택 등록, 같은 지역·분야 중복 거절, 시도 없는 '중구' 거절). 대표 승인 후 적용.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
create table public.partner_memberships (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  category text not null check (category in ('general','seafood','meat','liquor','oil','ads')),
  region text not null check (case when category='ads' then region='*' else region ~ '^[가-힣]+(특별시|광역시|특별자치시|도|특별자치도) [가-힣]+[시군구]$' end),
  status text not null default 'active' check (status in ('active','paused','ended')),
  starts_on date not null default (now() at time zone 'Asia/Seoul')::date,
  ends_on date check (ends_on >= starts_on),
  plan_amount_won bigint not null default 0 check (plan_amount_won >= 0),
  note text not null default '',
  created_by text not null,
  actor text not null,
  check ((status='ended') = (ends_on is not null))
);
create unique index partner_active_region on public.partner_memberships(region,category)
  where status='active' and category <> 'ads';
create unique index partner_active_ads on public.partner_memberships(category)
  where status='active' and category='ads';
create table public.partner_membership_audit (
  id bigint generated always as identity primary key,
  membership_id uuid not null references public.partner_memberships(id),
  actor text not null, previous_status text, status text not null, changed_at timestamptz not null default now()
);
create function public.audit_partner_membership() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  if tg_op='UPDATE' and (old.status='ended' or old.company_id<>new.company_id or old.region<>new.region or old.category<>new.category) then
    raise exception 'invalid membership transition';
  end if;
  insert into public.partner_membership_audit(membership_id,actor,previous_status,status)
    values(new.id,new.actor,old.status,new.status);
  return new;
end $$;
create trigger membership_history after insert or update on public.partner_memberships
  for each row execute function public.audit_partner_membership();
alter table public.partner_memberships enable row level security;
alter table public.partner_membership_audit enable row level security;
revoke all on public.partner_memberships,public.partner_membership_audit from public,anon,authenticated;
grant select,insert,update on public.partner_memberships to service_role;
grant select,insert on public.partner_membership_audit to service_role;
insert into public.admin_audit_logs (action, target_type, target_id, metadata)
values ('db_migration_applied', 'table', null, jsonb_build_object('file', '20261231-d1-partner-memberships.sql', 'tables', jsonb_build_array('partner_memberships','partner_membership_audit')));
commit;
