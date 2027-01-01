begin;
drop view if exists public.partner_settlement_review;
drop function if exists public.review_partner_settlement();
commit;
