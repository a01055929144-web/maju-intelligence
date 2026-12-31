begin;
drop function if exists public.collect_partner_receipts_v1(uuid);
drop trigger if exists p3_first_trade on public.partner_referrals;
drop function if exists public.p3_stamp_first_trade();
alter table public.partner_referrals drop column if exists first_trade_at;
commit;
