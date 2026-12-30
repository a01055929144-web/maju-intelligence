-- Review only. Disable cutoff push and drain in-flight work first.
begin;
drop function public.claim_order_cutoff_push_v1(uuid,date);
drop table public.order_cutoff_deliveries;
drop table public.order_cutoff_summaries;
commit;
