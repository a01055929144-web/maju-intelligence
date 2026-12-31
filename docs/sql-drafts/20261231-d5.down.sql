begin;
drop function if exists public.stage_store_payments(boolean,uuid[],uuid[]);
drop table if exists public.store_payment_drafts;
commit;
