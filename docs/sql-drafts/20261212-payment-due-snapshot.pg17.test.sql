\set ON_ERROR_STOP on
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
end $$;
create table public.companies(id uuid primary key);
create table public.normalized_customers(id uuid, company_id uuid, primary key(company_id,id));
create table public.store_order_settings(company_id uuid primary key, payment_due_rule text);
create table public.store_order_customer_rules(company_id uuid, customer_id uuid, payment_due_rule text, primary key(company_id,customer_id));
create table public.business_documents(
  id uuid primary key, company_id uuid not null, customer_id uuid, document_type text not null,
  document_date date not null, status text not null, confirmed_at timestamptz
);
insert into public.companies values
  ('00000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002');
insert into public.normalized_customers values
  ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001');
insert into public.store_order_customer_rules values
  ('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','7일'),
  ('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','월말'),
  ('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000004','15일');

-- This row was already confirmed before the snapshot draft existed.
insert into public.business_documents values
  ('20000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','sale','2026-12-01','confirmed','2026-12-01 00:00:00+00');

\ir 20261212-payment-due-snapshot.sql

do $$ begin
  begin
    insert into public.business_documents values
      ('20000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','sale','2026-12-20','draft',null,null,'2026-12-27');
    assert false, 'rule-null/date-present pair must be rejected';
  exception when check_violation then null;
  end;
end $$;

insert into public.business_documents values
  ('20000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','sale','2026-12-20','draft',null,null,null),
  ('20000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','sale','2028-02-10','draft',null,null,null),
  ('20000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003','sale','2026-12-20','draft',null,null,null),
  ('20000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000004','sale','2026-12-20','draft',null,null,null);
update public.business_documents set status='confirmed', confirmed_at=clock_timestamp() where status='draft';

do $$ begin
  assert (select (payment_due_rule_snapshot,payment_due_date) from public.business_documents where id='20000000-0000-4000-8000-000000000001') = row('7일'::text,'2026-12-27'::date);
  assert (select (payment_due_rule_snapshot,payment_due_date) from public.business_documents where id='20000000-0000-4000-8000-000000000002') = row('월말'::text,'2028-02-29'::date);
  assert (select payment_due_rule_snapshot is null and payment_due_date is null from public.business_documents where id='20000000-0000-4000-8000-000000000003');
  assert (select (payment_due_rule_snapshot,payment_due_date) from public.business_documents where id='20000000-0000-4000-8000-000000000004') = row('15일'::text,'2027-01-04'::date);
  assert (select payment_due_rule_snapshot is null and payment_due_date is null from public.business_documents where id='20000000-0000-4000-8000-000000000005');
  update public.store_order_customer_rules set payment_due_rule='15일'
    where company_id='00000000-0000-4000-8000-000000000001'
      and customer_id='10000000-0000-4000-8000-000000000001';
  insert into public.store_order_customer_rules values
    ('00000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003','7일');
  update public.business_documents set status='draft' where id in (
    '20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000005');
  update public.business_documents set status='confirmed', confirmed_at=clock_timestamp() where id in (
    '20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000005');
  assert (select payment_due_date from public.business_documents where id='20000000-0000-4000-8000-000000000001') = '2026-12-27'::date;
  assert (select payment_due_rule_snapshot is null and payment_due_date is null from public.business_documents where id='20000000-0000-4000-8000-000000000003');
  assert (select payment_due_rule_snapshot is null and payment_due_date is null from public.business_documents where id='20000000-0000-4000-8000-000000000005');
  assert not has_function_privilege('anon','public.snapshot_business_document_payment_due()','execute');
  assert not has_function_privilege('authenticated','public.snapshot_business_document_payment_due()','execute');
end $$;

\set ON_ERROR_STOP off
\ir 20261212-payment-due-snapshot.down.sql
\set ON_ERROR_STOP on
do $$ begin
  assert exists(select 1 from information_schema.columns where table_schema='public' and table_name='business_documents' and column_name='payment_due_date');
  assert exists(select 1 from public.business_documents where payment_due_date is not null);
end $$;
