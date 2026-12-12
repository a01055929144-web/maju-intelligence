-- DRAFT ONLY. N3b: tell the company when a store adds to, edits or reopens an order (kinds merged/edited/reopened).
-- These kinds are written only by the store submit path (CX-157); company-side adds use customer_added and stay silent.
-- Does not touch notify_company_store_order_n3 (created) or queue_order_web_push_v1 (O4: created/reopened only; merged is "to review").
begin;
set local lock_timeout='3s'; set local statement_timeout='30s';
do $$ begin
  if to_regclass('public.company_notifications') is null
    or to_regclass('public.store_order_change_events') is null
    or to_regclass('public.store_orders') is null then raise exception 'n3b_dependencies_required'; end if;
  if to_regprocedure('public.notify_company_store_order_change_n3b()') is not null then raise exception 'n3b_already_applied'; end if;
end $$;

create function public.notify_company_store_order_change_n3b() returns trigger language plpgsql security invoker
set search_path=public,pg_temp as $$
declare v_order public.store_orders%rowtype;
begin
  if new.kind not in ('merged','edited','reopened') then return new; end if;
  -- two events of one order in flight must not both pass the "already open" check below
  perform pg_advisory_xact_lock(hashtextextended('n3b:'||new.order_id::text,0));
  select * into strict v_order from public.store_orders where company_id=new.company_id and id=new.order_id;
  insert into public.company_notifications(company_id,notification_type,store_account_id,order_id,customer_id,idempotency_key)
    select new.company_id,'order_changed',v_order.store_account_id,new.order_id,v_order.customer_id,
      'n3b:order:'||new.order_id||':'||coalesce(new.revision,v_order.revision)
    where not exists(select 1 from public.company_notifications n
      where n.company_id=new.company_id and n.notification_type='order_changed' and n.order_id=new.order_id and n.processed_at is null)
    on conflict(company_id,idempotency_key) do nothing;
  return new;
end $$;
revoke all on function public.notify_company_store_order_change_n3b() from public,anon,authenticated;
grant execute on function public.notify_company_store_order_change_n3b() to service_role;
create trigger notify_company_store_order_change_n3b after insert on public.store_order_change_events
  for each row execute function public.notify_company_store_order_change_n3b();
commit;
