\set ON_ERROR_STOP on
-- N3b: store add/edit/reopen -> one open "order_changed" notification per order; processed -> next change makes a new one.
-- Runs on the CX-157 disposable DB right after store-order-one-per-day-cx157 (needs company_notifications from S-2b).
do $$ begin
  if current_database()<>'store_member_order_test' or current_setting('server_version_num')::int/10000<>17
    then raise exception 'n3b_disposable_pg17_required'; end if;
end $$;
\ir ../../docs/sql-drafts/2026-12-02-N3b-store-order-change-notification.sql

do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a constant uuid:='30000000-0000-4000-8000-000000000001';
  u constant uuid:='50000000-0000-4000-8000-000000000001'; p1 constant uuid:='60000000-0000-4000-8000-000000000001';
  p2 constant uuid:='60000000-0000-4000-8000-0000000000a2'; d constant date:='2099-03-15';
  o uuid; rev int; n int;
begin
  -- created: N3 owns it, N3b stays silent
  o:=(public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1)),gen_random_uuid(),null,null,'',a,u)->>'id')::uuid;
  if exists(select 1 from public.company_notifications where order_id=o and notification_type='order_changed') then raise exception 'n3b_created_notified'; end if;
  -- merged (same day, no order id) -> 1
  perform public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p2,'quantity',1)),gen_random_uuid(),null,null,'',a,u);
  if (select count(*) from public.company_notifications where order_id=o and notification_type='order_changed' and processed_at is null)<>1
    then raise exception 'n3b_merged_missing'; end if;
  -- edited -> still 1 (grouped)
  rev:=(select revision from public.store_orders where id=o);
  perform public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',3),jsonb_build_object('productId',p2,'quantity',1)),gen_random_uuid(),o,rev,'',a,u);
  if (select count(*) from public.store_order_change_events where order_id=o and kind='edited')<1 then raise exception 'n3b_no_edit_event'; end if;
  -- reopened -> still 1
  update public.store_orders set status='received' where id=o;
  rev:=(select revision from public.store_orders where id=o);
  perform public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',4),jsonb_build_object('productId',p2,'quantity',1)),gen_random_uuid(),o,rev,'',a,u);
  if (select count(*) from public.store_order_change_events where order_id=o and kind='reopened')<>1 then raise exception 'n3b_no_reopen_event'; end if;
  select count(*) into n from public.company_notifications where order_id=o and notification_type='order_changed';
  if n<>1 then raise exception 'n3b_not_grouped_%',n; end if;
  -- processed -> next change opens a new one
  update public.company_notifications set processed_at=clock_timestamp() where order_id=o and notification_type='order_changed';
  rev:=(select revision from public.store_orders where id=o);
  perform public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',5),jsonb_build_object('productId',p2,'quantity',1)),gen_random_uuid(),o,rev,'',a,u);
  if (select count(*) from public.company_notifications where order_id=o and notification_type='order_changed')<>2
    or (select count(*) from public.company_notifications where order_id=o and notification_type='order_changed' and processed_at is null)<>1
    then raise exception 'n3b_after_processed_failed'; end if;
  if exists(select 1 from public.company_notifications where company_id<>c and order_id=o) then raise exception 'n3b_scope_failed'; end if;
end $$;

-- permissions: only service_role may execute the trigger function
do $$ begin
  if has_function_privilege('anon','public.notify_company_store_order_change_n3b()','execute')
    or has_function_privilege('authenticated','public.notify_company_store_order_change_n3b()','execute')
    then raise exception 'n3b_function_exposed'; end if;
end $$;

\ir ../../docs/sql-drafts/2026-12-02-N3b-store-order-change-notification.down.sql
do $$ begin
  if to_regprocedure('public.notify_company_store_order_change_n3b()') is not null
    or exists(select 1 from pg_trigger where tgname='notify_company_store_order_change_n3b' and not tgisinternal)
    then raise exception 'n3b_down_incomplete'; end if;
end $$;
select 'n3b_store_order_change_notification_pg17_pass';
