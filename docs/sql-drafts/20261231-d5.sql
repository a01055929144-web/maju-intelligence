-- D5 money draft. Requires D4 #2791 verified full history adapter with exact occurred_at.
-- Missing adapter/table or either allowlist disables staging. Service only.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
alter table public.ad_store_benefits
  add column benefit_kind text check (benefit_kind in ('first_trade_promo','paid_ad')),
  add column cost_cap_won bigint check (cost_cap_won >= 0),
  add column cost_bearer text check (cost_bearer in ('maju','distributor','split')),
  add constraint promo_zero_fee check (unit_fee_krw = 0);

create table public.partner_promo_claims (
  id uuid primary key default gen_random_uuid(),
  benefit_id uuid not null references public.ad_store_benefits(id),
  store_key text not null check (btrim(store_key) <> ''),
  company_id uuid not null references public.companies(id),
  referral_id uuid not null references public.partner_referrals(id),
  evidence_id uuid not null,
  occurred_at timestamptz not null,
  collected_amount bigint not null check (collected_amount > 0),
  cost_cap_won bigint check (cost_cap_won >= 0),
  cost_bearer text check (cost_bearer in ('maju','distributor','split')),
  status text not null default 'pending' check (status in ('pending','approved','paid','cancelled')),
  cancel_reason text,
  check (status in ('pending','cancelled') or (cost_cap_won is not null and cost_bearer is not null)),
  check ((status='cancelled') = (nullif(trim(cancel_reason),'') is not null))
);
create unique index active_store_claim on public.partner_promo_claims(store_key) where status <> 'cancelled';

create function public.check_claim_status() returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if (tg_op='INSERT' and new.status <> 'pending') or
     (tg_op='UPDATE' and old.status <> new.status and not (
       (old.status='pending' and new.status in ('approved','cancelled')) or
       (old.status='approved' and new.status in ('paid','cancelled')))) then
    raise exception 'invalid claim transition';
  end if;
  return new;
end;
$$;
create trigger claim_status before insert or update on public.partner_promo_claims
for each row execute function public.check_claim_status();
alter table public.partner_promo_claims enable row level security;
revoke all on public.partner_promo_claims from public, anon, authenticated;

create function public.stage_store_payments(
  promo_id uuid default null,
  enabled boolean default false,
  company_allowlist uuid[] default '{}',
  referral_allowlist uuid[] default '{}'
) returns bigint language plpgsql security invoker set search_path = pg_catalog as $$
declare
  inserted_count bigint;
begin
  if enabled is not true or to_regclass('public.partner_promo_claims') is null
     or to_regclass('public.ad_store_benefits') is null
     or not exists (select from pg_attribute where attrelid=to_regclass('public.attributed_trades')
       and attname='occurred_at' and not attisdropped) then
    return 0;
  end if;

  insert into public.partner_promo_claims
    (store_key, company_id, referral_id, evidence_id, occurred_at, collected_amount, benefit_id, cost_cap_won, cost_bearer)
  select first_receipt.*, benefit.id, benefit.cost_cap_won, benefit.cost_bearer from (
    select distinct on (store_key) store_key, company_id, referral_id, evidence_id, occurred_at, collected_amount
    from public.attributed_trades
    where status='approved' and evidence_kind='receipt' and collected_amount > 0 and occurred_at is not null and evidence_id is not null
      and nullif(btrim(store_key), '') is not null
    order by store_key, occurred_at, evidence_id
  ) first_receipt
  join public.ad_store_benefits benefit on benefit.id=promo_id and benefit.enabled
    and benefit.benefit_kind='first_trade_promo'
  where company_id = any(company_allowlist) and referral_id = any(referral_allowlist)
  on conflict (store_key) where status <> 'cancelled' do nothing;
  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;
revoke all on function public.stage_store_payments(uuid,boolean,uuid[],uuid[]) from public, anon, authenticated;
grant execute on function public.stage_store_payments(uuid,boolean,uuid[],uuid[]) to service_role;
grant select, insert, update on public.partner_promo_claims to service_role;
insert into public.admin_audit_logs (action, target_type, target_id, metadata)
values ('db_migration_applied', 'table', null, jsonb_build_object('file', '20261231-d5.sql', 'tables', jsonb_build_array('partner_promo_claims'), 'altered', jsonb_build_array('ad_store_benefits'), 'functions', jsonb_build_array('stage_store_payments','check_claim_status')));
commit;
