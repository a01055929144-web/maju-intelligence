-- DRAFT ONLY. Centralize company new-order notifications on the CX-157 order event.
begin;
do $$ begin
  if to_regclass('public.company_notifications') is null
    or to_regclass('public.store_order_change_events') is null
    or to_regclass('public.store_orders') is null then raise exception 'n3_order_notification_dependencies_required'; end if;
  if to_regprocedure('public.notify_company_store_order_n3()') is not null then raise exception 'n3_order_notification_already_applied'; end if;
end $$;

create function public.notify_company_store_order_n3() returns trigger language plpgsql
set search_path=public,pg_temp as $$
declare v_order public.store_orders%rowtype;
begin
  if new.kind<>'created' then return new; end if;
  select * into strict v_order from public.store_orders where company_id=new.company_id and id=new.order_id;
  insert into public.company_notifications(company_id,notification_type,store_account_id,order_id,customer_id,idempotency_key)
    select new.company_id,'new_order',v_order.store_account_id,new.order_id,v_order.customer_id,'n3:order:'||new.order_id
    where not exists(select 1 from public.company_notifications n
      where n.company_id=new.company_id and n.notification_type='new_order' and n.order_id=new.order_id)
    on conflict(company_id,idempotency_key) do nothing;
  return new;
end $$;
revoke all on function public.notify_company_store_order_n3() from public,anon,authenticated;
create trigger notify_company_store_order_n3 after insert on public.store_order_change_events
  for each row execute function public.notify_company_store_order_n3();
commit;
