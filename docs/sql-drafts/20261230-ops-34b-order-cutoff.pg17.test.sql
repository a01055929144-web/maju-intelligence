-- Synthetic, empty local cluster only. Deliberately fails if these objects already exist.
create role anon;
create role authenticated;
create role service_role bypassrls;
create table public.companies(id uuid primary key);
create table public.store_order_settings(company_id uuid primary key,cutoff_days_before smallint,cutoff_time time);
create table public.company_profiles(company_id uuid primary key,delivery_weekdays smallint[]);
create table public.store_order_holidays(company_id uuid,territory_id uuid,kind text,weekday smallint,month smallint,day smallint,holiday_date date);
create table public.store_orders(id uuid primary key default gen_random_uuid(),company_id uuid,delivery_date date,status text);
create table public.order_push_subscriptions(id uuid primary key default gen_random_uuid(),company_id uuid,user_id uuid default gen_random_uuid(),enabled boolean default true,expires_at timestamptz,unique(company_id,id));
\ir 20261230-ops-34b-order-cutoff.sql
begin;
do $$
declare
  c uuid:=gen_random_uuid(); other uuid:=gen_random_uuid();
  d date:=(statement_timestamp() at time zone 'Asia/Seoul')::date+1;
  a uuid;
begin
  assert not has_function_privilege('authenticated','public.claim_order_cutoff_push_v1(uuid,date)','execute');
  assert not has_table_privilege('anon','public.order_cutoff_summaries','select');
  insert into public.companies values(c),(other);
  insert into public.store_order_settings values(c,1,'24:00'),(other,1,'00:00');
  insert into public.company_profiles values(c,'{0,1,2,3,4,5,6}'),(other,'{0,1,2,3,4,5,6}');
  insert into public.order_push_subscriptions(company_id) values(c),(c),(other);
  insert into public.order_push_subscriptions(company_id,enabled) values(c,false);
  insert into public.order_push_subscriptions(company_id,expires_at) values(c,now()-interval '1 day');
  insert into public.store_orders(company_id,delivery_date,status)
  values(c,d,'received'),(c,d,'received'),(other,d,'received'),(c,d,'submitted'),(c,d,'cancelled'),(c,d+1,'received');
  assert (select count(*) from public.claim_order_cutoff_push_v1(c,d))=0;
  update public.store_order_settings set cutoff_time='00:00' where company_id=c;
  insert into public.store_order_holidays(company_id,kind,holiday_date) values(c,'date',d);
  assert (select count(*) from public.claim_order_cutoff_push_v1(c,d))=0;
  delete from public.store_order_holidays;
  assert (select count(*) from public.claim_order_cutoff_push_v1(c,d+1))=0;
  insert into public.store_orders(company_id,delivery_date,status)
    select c,d,'received' from generate_series(1,999);
  assert (select count(*) from public.claim_order_cutoff_push_v1(c,d))=0;
  assert not exists(select from public.order_cutoff_summaries where company_id=c);
  delete from public.store_orders where id in (
    select id from public.store_orders where company_id=c and delivery_date=d and status='received' limit 999
  );
  update public.company_profiles set delivery_weekdays='{}' where company_id=c;
  assert (select count(*) from public.claim_order_cutoff_push_v1(c,d))=0;
  update public.company_profiles set delivery_weekdays='{0,1,2,3,4,5,6}' where company_id=c;
  assert (select count(*) from public.claim_order_cutoff_push_v1(c,d) where company_id=c and received_count=2 and delivery_date=d)=2;
  assert (select count(*) from public.claim_order_cutoff_push_v1(c,d))=0;
  update public.order_cutoff_deliveries set finished_at=now() where id=(select id from public.order_cutoff_deliveries limit 1);
  update public.order_cutoff_deliveries set claimed_until=now()-interval '10 seconds';
  insert into public.store_orders(company_id,delivery_date,status) values(c,d,'received');
  select id into strict a from public.claim_order_cutoff_push_v1(c,d) where received_count=2 and attempts=2;
  assert a is not null;
  update public.order_cutoff_deliveries set claimed_until=null,attempts=5 where id=a;
  assert (select count(*) from public.claim_order_cutoff_push_v1(c,d))=0;
  delete from public.store_orders where company_id=other;
  assert (select count(*) from public.claim_order_cutoff_push_v1(other,d))=0;
  insert into public.store_orders(company_id,delivery_date,status) values(other,d,'received');
  assert (select count(*) from public.claim_order_cutoff_push_v1(other,d))=0;
  assert (select count(*) from public.order_cutoff_summaries)=2;
  update public.order_cutoff_summaries set cutoff_day=cutoff_day-1 where company_id=c;
  update public.order_cutoff_deliveries set attempts=1,claimed_until=null;
  assert (select count(*) from public.claim_order_cutoff_push_v1(c,d))=0;
  assert (select count(*) from public.order_cutoff_deliveries)=2;
end $$;
rollback;
\ir 20261230-ops-34b-order-cutoff.down.sql
