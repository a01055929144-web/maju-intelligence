-- CX-F4 rollback draft. Inspect whether later events exist before applying.
begin;
drop table public.sales_drop_funnel_events;
commit;
