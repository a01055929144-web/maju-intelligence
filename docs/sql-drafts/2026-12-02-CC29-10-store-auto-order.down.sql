begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
drop table public.store_auto_order_executions;
drop table public.store_auto_order_settings;
commit;
