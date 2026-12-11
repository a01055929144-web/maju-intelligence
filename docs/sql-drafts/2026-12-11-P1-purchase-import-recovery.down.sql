-- DRAFT ONLY. Destructive rollback; do not run after production use without data export approval.
begin;
drop table if exists public.purchase_cost_import_pending_rows;
commit;
