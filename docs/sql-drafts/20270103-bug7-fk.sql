-- psql autocommit only. Never wrap CONCURRENTLY in BEGIN.
-- Preflight: stop on equivalent indexes or invalid remnants. Resume only after CX-00 review.
\set ON_ERROR_STOP on
set lock_timeout='3s';
set statement_timeout='15min';
create index concurrently bug7_partner_memberships_company_id on public.partner_memberships(company_id);
create index concurrently bug7_partner_promo_claims_benefit_id on public.partner_promo_claims(benefit_id);
create index concurrently bug7_partner_promo_claims_company_id on public.partner_promo_claims(company_id);
create index concurrently bug7_partner_promo_claims_referral_id on public.partner_promo_claims(referral_id);
create index concurrently bug7_attributed_trades_referral_id on public.attributed_trades(referral_id);
create index concurrently bug7_crm_subject_links_lead_id on public.crm_subject_links(lead_id);
create index concurrently bug7_crm_subject_links_customer_id on public.crm_subject_links(customer_id);
create index concurrently bug7_crm_subject_links_store_account_id on public.crm_subject_links(store_account_id);
create index concurrently bug7_lead_customer_links_lead_id on public.lead_customer_links(lead_id);
create index concurrently bug7_lead_customer_links_customer_id on public.lead_customer_links(customer_id);
create index concurrently bug7_ad_store_benefits_region_group_id on public.ad_store_benefits(region_group_id);
create index concurrently bug7_partner_ledger_entries_reverses_entry_id on public.partner_ledger_entries(company_id,reverses_entry_id);
insert into public.admin_audit_logs(action,target_type,target_id,metadata)
values('fk_indexes_added','schema',null,jsonb_build_object('actor',session_user,'reason','BUG7','file','20270103-bug7-fk.sql','count',12));
reset statement_timeout;
reset lock_timeout;
