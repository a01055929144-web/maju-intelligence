begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
lock table public.store_auto_order_settings, public.store_auto_order_executions in access exclusive mode nowait;
do $$ begin
  if exists (select 1 from public.store_auto_order_settings)
    or exists (select 1 from public.store_auto_order_executions) then
    raise exception 'cc29_10_down_refuses_live_data';
  end if;
end $$;
drop table public.store_auto_order_executions;
drop table public.store_auto_order_settings;
commit;
