\set ON_ERROR_STOP on
-- N3: the same CX-157 created event feeds the company inbox and the existing web-push queue.
do $$ begin
  if current_database()<>'store_member_order_test' or current_setting('server_version_num')::int/10000<>17
    then raise exception 'n3_disposable_pg17_required'; end if;
end $$;
\ir ../../docs/sql-drafts/2026-11-30-R22b-order-web-push.sql
\ir ../../docs/sql-drafts/2026-12-01-N3-store-order-company-notification.sql

insert into public.order_push_subscriptions(company_id,user_id,endpoint_hash,endpoint,p256dh,auth)
values('00000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000002',
  encode(sha256(convert_to('https://fcm.googleapis.com/n3','UTF8')),'hex'),'https://fcm.googleapis.com/n3',repeat('A',87),repeat('B',22));

do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a constant uuid:='30000000-0000-4000-8000-000000000001';
  u constant uuid:='50000000-0000-4000-8000-000000000001'; p constant uuid:='60000000-0000-4000-8000-000000000001';
  o uuid;
begin
  o:=(public.place_store_account_order(c,'2099-07-08',jsonb_build_array(jsonb_build_object('productId',p,'quantity',1)),gen_random_uuid(),null,null,'',a,u)->>'id')::uuid;
  if (select count(*) from public.company_notifications where company_id=c and notification_type='new_order' and order_id=o)<>1
    or (select count(*) from public.order_push_deliveries where company_id=c and order_id=o and kind='created')<>1
    then raise exception 'n3_existing_producer_not_deduplicated'; end if;
end $$;

create function public.zz_n3_skip_legacy_notification() returns trigger language plpgsql as $$
begin
  if new.notification_type='new_order' and new.idempotency_key not like 'n3:order:%' then return null; end if;
  return new;
end $$;
create trigger zz_n3_skip_legacy_notification before insert on public.company_notifications
  for each row execute function public.zz_n3_skip_legacy_notification();
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a constant uuid:='30000000-0000-4000-8000-000000000001';
  u constant uuid:='50000000-0000-4000-8000-000000000001'; p constant uuid:='60000000-0000-4000-8000-000000000001';
  o uuid;
begin
  o:=(public.place_store_account_order(c,'2099-07-09',jsonb_build_array(jsonb_build_object('productId',p,'quantity',1)),gen_random_uuid(),null,null,'',a,u)->>'id')::uuid;
  if (select count(*) from public.company_notifications where company_id=c and notification_type='new_order' and order_id=o
      and idempotency_key='n3:order:'||o)<>1
    or (select count(*) from public.order_push_deliveries where company_id=c and order_id=o and kind='created')<>1
    then raise exception 'n3_event_fanout_failed'; end if;
  if exists(select 1 from public.company_notifications where company_id<>c and order_id=o)
    or exists(select 1 from public.order_push_deliveries where company_id<>c and order_id=o)
    then raise exception 'n3_company_scope_failed'; end if;
end $$;
drop trigger zz_n3_skip_legacy_notification on public.company_notifications;
drop function public.zz_n3_skip_legacy_notification();

\ir ../../docs/sql-drafts/2026-12-01-N3-store-order-company-notification.down.sql
do $$ begin
  if to_regprocedure('public.notify_company_store_order_n3()') is not null
    or exists(select 1 from pg_trigger where tgname='notify_company_store_order_n3' and not tgisinternal)
    then raise exception 'n3_down_incomplete'; end if;
end $$;
delete from public.order_push_deliveries;
delete from public.order_push_subscriptions;
\ir ../../docs/sql-drafts/2026-11-30-R22b-order-web-push.down.sql
select 'n3_store_order_company_notification_pg17_pass';
