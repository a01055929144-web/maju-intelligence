-- Draft only. Requires D3 and D4. No historical timestamp backfill.
begin;
alter table public.partner_referrals add column first_trade_at timestamptz;
create function public.p3_stamp_first_trade() returns trigger language plpgsql set search_path=pg_catalog as $$
begin
  new.first_trade_at := case when old.status in ('contacted','quoted') and new.status='first_trade'
    and old.first_trade_at is null then clock_timestamp() else old.first_trade_at end;
  return new;
end $$;
create trigger p3_first_trade before update on public.partner_referrals
for each row execute function public.p3_stamp_first_trade();

-- Fail closed until the verified allocation adapter is provided. No raw ledger creation-time fallback.
create function public.collect_partner_receipts_v1(p_company uuid) returns integer
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare inserted integer;
begin
  if p_company is null or to_regclass('public.verified_partner_receipt_allocations') is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('p3:'||p_company::text,0));
  perform id from public.partner_referrals where target_company_id=p_company and first_trade_at is not null order by id for share;
  insert into public.attributed_trades(referral_id,company_id,store_key,evidence_kind,evidence_id,occurred_at,
    occurred_on,supply_amount,collected_amount,refund_amount,status)
  select r.id,r.target_company_id,r.store_key,'receipt',e.allocation_id,e.received_at,
    (e.received_at at time zone 'Asia/Seoul')::date,e.supply_won,e.collected_supply_won,0,'pending'
  from public.verified_partner_receipt_allocations e
  join public.partner_referrals r on r.id=e.referral_id and r.target_company_id=e.company_id and r.store_key=e.store_key
  where e.company_id=p_company and e.allocation_id is not null and e.is_normal is true and e.exact_time is true
    and e.received_at is not null and isfinite(e.received_at) and e.received_at<=statement_timestamp()
    and r.status in ('first_trade','closed') and e.received_at>r.first_trade_at
    and (r.relationship_ended_at is null or e.received_at<r.relationship_ended_at)
    and e.collected_supply_won between 1 and e.supply_won
  on conflict(company_id,evidence_kind,evidence_id) do nothing;
  get diagnostics inserted = row_count;
  return inserted;
end $$;
revoke all on function public.collect_partner_receipts_v1(uuid) from public,anon,authenticated;
grant execute on function public.collect_partner_receipts_v1(uuid) to service_role;
commit;
