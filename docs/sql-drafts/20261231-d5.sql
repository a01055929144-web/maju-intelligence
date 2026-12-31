-- D5 money draft. Requires D4 #2791 verified full history adapter with exact occurred_at.
-- Missing adapter/table or either allowlist disables staging. Service only.
begin;
create table public.store_payment_drafts (
  store_key text primary key check (btrim(store_key) <> ''),
  company_id uuid not null,
  referral_id uuid not null,
  evidence_id uuid not null,
  occurred_at timestamptz not null,
  collected_amount bigint not null check (collected_amount > 0),
  cost bigint check (cost >= 0),
  status text not null default 'pending' check (status = 'pending'),
  per_item_charge boolean not null default false check (not per_item_charge)
);
alter table public.store_payment_drafts enable row level security;
revoke all on public.store_payment_drafts from public, anon, authenticated;

create function public.stage_store_payments(
  enabled boolean default false,
  company_allowlist uuid[] default '{}',
  referral_allowlist uuid[] default '{}'
) returns bigint language plpgsql security invoker set search_path = pg_catalog as $$
declare
  inserted_count bigint;
begin
  if enabled is not true or to_regclass('public.store_payment_drafts') is null
     or to_regclass('public.d4_verified_receipts') is null then
    return 0;
  end if;

  insert into public.store_payment_drafts
    (store_key, company_id, referral_id, evidence_id, occurred_at, collected_amount)
  select * from (
    select distinct on (store_key) store_key, company_id, referral_id, evidence_id, occurred_at, collected_amount
    from public.d4_verified_receipts
    where collected_amount > 0 and occurred_at is not null and evidence_id is not null
      and nullif(btrim(store_key), '') is not null
    order by store_key, occurred_at, evidence_id
  ) first_receipt
  where company_id = any(company_allowlist) and referral_id = any(referral_allowlist)
  on conflict (store_key) do nothing;
  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;
revoke all on function public.stage_store_payments(boolean,uuid[],uuid[]) from public, anon, authenticated;
commit;
