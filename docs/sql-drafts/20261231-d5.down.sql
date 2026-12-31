begin;
drop function if exists public.stage_store_payments(uuid,boolean,uuid[],uuid[]);
drop table if exists public.partner_promo_claims;
drop function if exists public.check_claim_status();
alter table public.ad_store_benefits drop constraint promo_zero_fee,
  drop column benefit_kind, drop column cost_cap_won, drop column cost_bearer;
commit;
