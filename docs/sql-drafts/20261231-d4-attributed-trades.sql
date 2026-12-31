-- D4 review draft only. Requires D3 #2789. Amounts in KRW excluding VAT.
begin;
create table public.attributed_trades (
  id uuid primary key default gen_random_uuid(),
  referral_id uuid not null references public.partner_referrals(id),
  company_id uuid not null references public.companies(id),
  store_key text not null,
  evidence_kind text not null check (evidence_kind in ('receipt','return')),
  evidence_id uuid not null,
  occurred_on date not null,
  supply_amount bigint not null check (supply_amount >= 0),
  collected_amount bigint not null check (collected_amount between 0 and supply_amount),
  refund_amount bigint not null check (refund_amount >= 0),
  period_month date generated always as (occurred_on - (extract(day from occurred_on)::int - 1)) stored,
  status text not null default 'pending' check (status in ('pending','approved','excluded')),
  exclude_reason text,
  approved_by uuid,
  approved_at timestamptz,
  unique(company_id,evidence_kind,evidence_id),
  check ((evidence_kind='receipt' and collected_amount>0 and refund_amount=0)
      or (evidence_kind='return' and collected_amount=0 and refund_amount>0)),
  check ((status='approved' and approved_by is not null and approved_at is not null)
      or (status<>'approved' and approved_by is null and approved_at is null)),
  check ((status='excluded' and nullif(trim(exclude_reason),'') is not null)
      or (status<>'excluded' and exclude_reason is null))
);
alter table public.attributed_trades enable row level security;
revoke all on public.attributed_trades from public, anon, authenticated;
create index attributed_trades_month on public.attributed_trades(company_id,period_month,status);
commit;
