-- psql autocommit only. Never wrap CONCURRENTLY in BEGIN.
-- Preflight: stop on equivalent indexes or invalid remnants. Resume only after CX-00 review.
\set ON_ERROR_STOP on
set lock_timeout='3s';
set statement_timeout='15min';
drop index concurrently public.bug7_partner_memberships_company_id;
drop index concurrently public.bug7_partner_promo_claims_benefit_id;
drop index concurrently public.bug7_partner_promo_claims_company_id;
drop index concurrently public.bug7_partner_promo_claims_referral_id;
drop index concurrently public.bug7_attributed_trades_referral_id;
drop index concurrently public.bug7_crm_subject_links_lead_id;
drop index concurrently public.bug7_crm_subject_links_customer_id;
drop index concurrently public.bug7_crm_subject_links_store_account_id;
drop index concurrently public.bug7_lead_customer_links_lead_id;
drop index concurrently public.bug7_lead_customer_links_customer_id;
drop index concurrently public.bug7_ad_store_benefits_region_group_id;
drop index concurrently public.bug7_partner_ledger_entries_reverses_entry_id;
insert into public.admin_audit_logs(action,target_type,target_id,metadata)
values('fk_indexes_removed','schema',null,jsonb_build_object('actor',session_user,'reason','BUG7','file','20270103-bug7-fk.down.sql','count',12));
reset statement_timeout;
reset lock_timeout;
