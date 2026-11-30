\set ON_ERROR_STOP on
do $$ begin
  if current_setting('server_version_num')::integer/10000<>17 then raise exception 'PG17 required'; end if;
end $$;
create role anon; create role authenticated; create role service_role bypassrls;
create table public.companies(id uuid primary key);
create table public.store_orders(company_id uuid not null references public.companies(id),id uuid not null,known_total bigint,unique(company_id,id));
create table public.store_order_change_events(id uuid primary key default gen_random_uuid(),company_id uuid not null,order_id uuid not null,kind text not null,revision integer,
  foreign key(company_id,order_id) references public.store_orders(company_id,id));
insert into public.companies values('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into public.store_orders values('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',1000),
('00000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002',2000);
create temporary table order_before as select md5(string_agg(row_to_json(o)::text,'' order by id)) fingerprint from public.store_orders o;
\ir 2026-11-30-R22b-order-web-push.sql
insert into public.order_push_subscriptions(company_id,user_id,endpoint_hash,endpoint,p256dh,auth)
select c.id,'20000000-0000-4000-8000-000000000001',encode(sha256(convert_to('https://fcm.googleapis.com/'||c.id,'UTF8')),'hex'),
'https://fcm.googleapis.com/'||c.id,repeat('A',87),repeat('B',22) from public.companies c;
insert into public.store_order_change_events(company_id,order_id,kind,revision)
select company_id,id,'created',1 from public.store_orders;
insert into public.store_order_change_events(company_id,order_id,kind,revision)
select company_id,id,'merged',2 from public.store_orders;
insert into public.store_order_change_events(company_id,order_id,kind,revision)
select company_id,id,'reopened',3 from public.store_orders;
do $$ declare n integer; begin
  if (select count(*) from public.order_push_deliveries)<>4 then raise exception 'created/reopened only'; end if;
  if exists(select 1 from public.order_push_deliveries d join public.order_push_subscriptions s on s.id=d.subscription_id where d.company_id<>s.company_id) then raise exception 'tenant leak'; end if;
  if has_table_privilege('anon','public.order_push_subscriptions','SELECT') or has_table_privilege('authenticated','public.order_push_deliveries','INSERT') then raise exception 'client access'; end if;
  if has_function_privilege('authenticated','public.claim_order_web_push_v1(uuid)','EXECUTE') then raise exception 'claim exposed'; end if;
  if (select count(*) from pg_class where oid in ('public.order_push_subscriptions'::regclass,'public.order_push_deliveries'::regclass) and relrowsecurity)<>2 then raise exception 'missing RLS'; end if;
  select count(*) into n from public.claim_order_web_push_v1('00000000-0000-4000-8000-000000000001');
  if n<>2 then raise exception 'company claim mismatch'; end if;
  select count(*) into n from public.claim_order_web_push_v1('00000000-0000-4000-8000-000000000001');
  if n<>0 then raise exception 'duplicate live claim'; end if;
  update public.order_push_deliveries set claimed_until=now()-interval '1 second' where company_id='00000000-0000-4000-8000-000000000001';
  select count(*) into n from public.claim_order_web_push_v1('00000000-0000-4000-8000-000000000001');
  if n<>2 then raise exception 'retry mismatch'; end if;
  if (select fingerprint from order_before)<>(select md5(string_agg(row_to_json(o)::text,'' order by id)) from public.store_orders o) then raise exception 'order rows changed'; end if;
end $$;
-- Rollback refuses live data; then explicitly clear synthetic-only fixtures.
\set ON_ERROR_STOP off
\ir 2026-11-30-R22b-order-web-push.down.sql
\set ON_ERROR_STOP on
do $$ begin if to_regclass('public.order_push_subscriptions') is null then raise exception 'unsafe down'; end if; end $$;
delete from public.order_push_deliveries;
delete from public.order_push_subscriptions;
\ir 2026-11-30-R22b-order-web-push.down.sql
do $$ begin if to_regclass('public.order_push_subscriptions') is not null then raise exception 'down failed'; end if; end $$;
\echo 'R22-b web push PG17 PASS'
