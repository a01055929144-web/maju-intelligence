\set ON_ERROR_STOP on
do $$ begin
  assert current_database()='cx62_cancel_prerequisite_test'
    and current_setting('server_version_num')::int / 10000=17, 'disposable PG17 required';
end $$;
create extension pgcrypto;
create extension dblink;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
end $$;
create table public.store_orders(id uuid primary key, company_id uuid not null, customer_id uuid not null,
  status text not null, revision integer not null, known_total bigint not null, updated_at timestamptz default now());
create table public.business_documents(id uuid primary key, company_id uuid not null, customer_id uuid,
  document_type text, source_type text, source_id uuid, source_key text, status text, total_amount bigint,
  unique(company_id,source_key));
create table public.business_document_lines(id uuid primary key, company_id uuid not null,
  document_id uuid references public.business_documents(id), quantity numeric, unit_price bigint);
create table public.admin_audit_logs(id uuid primary key default gen_random_uuid(), actor_user_id uuid,
  company_id uuid, action text, target_type text, target_id uuid, metadata jsonb, created_at timestamptz default now());
create table public.store_order_lines(id integer primary key, company_id uuid, order_id uuid, quantity numeric,
  unit_price bigint, tax_type text);
create table public.partner_ledger_entries(id integer primary key, amount bigint);
create table public.inventory_movements(id integer primary key, quantity numeric);
grant select,update on public.store_orders to service_role;
grant select,insert on public.admin_audit_logs to service_role;

-- Actual SQL objects, not the simplified CX-154 fixture trigger.
\ir 2026-11-29-CX-62-cancel-prerequisite.sql
\ir 2026-11-27-CX-154-customer-order-cancel.sql

create function public.cx62_id(n integer) returns uuid language sql immutable as $$
  select ('10000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid $$;
create function public.cx62_cancel(n integer, k integer default null,
  c uuid default '00000000-0000-4000-8000-000000000001') returns jsonb language sql as $$
  select public.cancel_customer_store_order(c,public.cx62_id(n),case when n=2 then 1 else 2 end,
    '합성 취소',public.cx62_id(coalesce(k,n)+1000),null,'합성 관리자') $$;
insert into store_orders
select cx62_id(n),case when n=5 then '00000000-0000-4000-8000-000000000002'::uuid
  else '00000000-0000-4000-8000-000000000001'::uuid end,
  '20000000-0000-4000-8000-000000000001',
  case when n=2 then 'submitted' when n=8 then 'in_delivery' else 'received' end,
  case when n=2 then 1 else 2 end,12345,now() from generate_series(1,11) n;
insert into business_documents
select cx62_id(n+100),company_id,case when n=11 then cx62_id(999) else customer_id end,
  'sale','order',id,case when n=4 then 'order:wrong' else 'order:'||id end,
  case when n=3 then 'confirmed' else 'draft' end,12345
from store_orders cross join lateral (select right(id::text,12)::int n) x where n not in (8,10);
-- Same source in a different company and a purchase are never cleanup targets.
insert into business_documents values
  (cx62_id(200),'00000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001',
   'sale','order',cx62_id(1),'order:'||cx62_id(1),'draft',777),
  (cx62_id(201),'00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
   'purchase','manual',cx62_id(1),'manual:1','draft',888);
insert into business_document_lines select id,company_id,id,2,100 from business_documents;
insert into store_order_lines select n,company_id,id,3,4115,'exempt'
  from store_orders cross join lateral (select right(id::text,12)::int n) x;
insert into partner_ledger_entries values(1,9876);
insert into inventory_movements values(1,7);
create temporary table before_money as select
  (select md5(string_agg(row_to_json(l)::text,'' order by id)) from store_order_lines l) lines,
  (select md5(string_agg(row_to_json(l)::text,'' order by id)) from partner_ledger_entries l) ledger,
  (select md5(string_agg(row_to_json(l)::text,'' order by id)) from inventory_movements l) inventory;

-- Run the existing invoker RPC with its actual allowed caller role.
set role service_role;
do $$ declare r jsonb; begin
  r:=public.cx62_cancel(1);
  assert r->>'status'='cancelled' and (r->>'revision')::int=3;
  assert public.cx62_cancel(1)=r, 'same key must replay';
  assert public.cx62_cancel(2)->>'status'='cancelled', 'submitted draft cleanup';
  assert public.cx62_cancel(10)->>'status'='cancelled', 'order with no document';
  begin
    perform public.cx62_cancel(1,1999); raise exception 'stale revision accepted';
  exception when raise_exception then assert sqlerrm='order_cancel_state_conflict'; end;
  begin
    perform public.cx62_cancel(3); raise exception 'confirmed document bypassed';
  exception when raise_exception then assert sqlerrm='order_cancel_document_requires_reversal'; end;
  begin
    perform public.cx62_cancel(4); raise exception 'wrong key ignored';
  exception when raise_exception then assert sqlerrm='order_cancel_document_link_conflict'; end;
  begin
    perform public.cx62_cancel(11); raise exception 'wrong customer ignored';
  exception when raise_exception then assert sqlerrm='order_cancel_document_link_conflict'; end;
  begin
    perform public.cx62_cancel(5); raise exception 'other company accepted';
  exception when raise_exception then assert sqlerrm='order_cancel_state_conflict'; end;
  begin
    perform public.cx62_cancel(8); raise exception 'in delivery accepted';
  exception when raise_exception then assert sqlerrm='order_cancel_state_conflict'; end;
end $$;
reset role;
do $$ begin
  assert not exists(select 1 from business_documents where id in (cx62_id(101),cx62_id(102)));
  assert not exists(select 1 from business_document_lines where document_id in (cx62_id(101),cx62_id(102)));
  assert (select count(*) from admin_audit_logs)=3;
  assert (select count(*) from business_documents where id in (cx62_id(200),cx62_id(201)))=2;
  assert (select status='received' and revision=2 from store_orders where id=cx62_id(3));
  assert (select status='confirmed' from business_documents where id=cx62_id(103));
  assert not exists(select 1 from admin_audit_logs where target_id in (cx62_id(3),cx62_id(4),cx62_id(11)));
end $$;

-- Deletion failure must roll back order, draft, lines and audit together.
create function public.cx62_refuse_delete() returns trigger language plpgsql as $$
begin raise exception 'synthetic_delete_failure'; end $$;
create trigger cx62_refuse_delete before delete on business_documents for each row
  when(old.id='10000000-0000-4000-8000-000000000106') execute function public.cx62_refuse_delete();
do $$ begin
  begin perform public.cx62_cancel(6); raise exception 'delete failure swallowed';
  exception when raise_exception then assert sqlerrm='synthetic_delete_failure'; end;
  assert (select status='received' and revision=2 from store_orders where id=cx62_id(6));
  assert exists(select 1 from business_documents where id=cx62_id(106));
  assert exists(select 1 from business_document_lines where document_id=cx62_id(106));
  assert not exists(select 1 from admin_audit_logs where target_id=cx62_id(6));
end $$;

-- Two cancellation keys for one revision: one success/audit only.
select dblink_connect('a',format('dbname=%L user=%L',current_database(),current_user));
select dblink_connect('b',format('dbname=%L user=%L',current_database(),current_user));
select dblink_exec('a','begin');
select * from dblink('a','select public.cx62_cancel(7)') as t(result jsonb);
select dblink_send_query('b','select public.cx62_cancel(7,700)');
select dblink_exec('a','commit');
select * from dblink_get_result('b',false) as t(result jsonb);
select * from dblink_get_result('b',false) as t(result jsonb);
do $$ begin
  assert dblink_error_message('b') like '%order_cancel_state_conflict%';
  assert (select count(*) from admin_audit_logs where target_id=cx62_id(7))=1;
  assert not exists(select 1 from business_documents where id=cx62_id(107));
end $$;

-- A document confirmed under its row lock wins over later cancellation; order rolls back.
select dblink_exec('a','begin');
select dblink_exec('a',$q$update public.business_documents set status='confirmed'
  where id=public.cx62_id(109)$q$);
select dblink_send_query('b','select public.cx62_cancel(9)');
select dblink_exec('a','commit');
select * from dblink_get_result('b',false) as t(result jsonb);
select * from dblink_get_result('b',false) as t(result jsonb);
do $$ begin
  assert dblink_error_message('b') like '%order_cancel_document_requires_reversal%';
  assert (select status='received' and revision=2 from store_orders where id=cx62_id(9));
  assert (select status='confirmed' from business_documents where id=cx62_id(109));
  assert not exists(select 1 from admin_audit_logs where target_id=cx62_id(9));
  assert (select md5(string_agg(row_to_json(l)::text,'' order by id)) from store_order_lines l)=(select lines from before_money);
  assert (select md5(string_agg(row_to_json(l)::text,'' order by id)) from partner_ledger_entries l)=(select ledger from before_money);
  assert (select md5(string_agg(row_to_json(l)::text,'' order by id)) from inventory_movements l)=(select inventory from before_money);
  assert not exists(select 1 from store_orders where known_total<>12345);
  assert not has_function_privilege('anon','public.remove_cancelled_order_sale_draft()','execute');
  assert not has_function_privilege('authenticated','public.remove_cancelled_order_sale_draft()','execute');
  assert not has_function_privilege('service_role','public.remove_cancelled_order_sale_draft()','execute');
  assert (select prosecdef and proconfig @> array['search_path=""'] from pg_proc
    where oid='public.remove_cancelled_order_sale_draft()'::regprocedure);
end $$;
select dblink_disconnect('a'),dblink_disconnect('b');

-- Both protected down cases must abort without removing protection.
\set ON_ERROR_STOP off
\ir 2026-11-29-CX-62-cancel-prerequisite.down.sql
\set ON_ERROR_STOP on
do $$ begin assert to_regprocedure('public.remove_cancelled_order_sale_draft()') is not null; end $$;
\ir 2026-11-27-CX-154-customer-order-cancel.down.sql
\set ON_ERROR_STOP off
\ir 2026-11-29-CX-62-cancel-prerequisite.down.sql
\set ON_ERROR_STOP on
do $$ begin assert to_regprocedure('public.remove_cancelled_order_sale_draft()') is not null; end $$;
-- Fixture cleanup only; down itself must never delete data.
drop trigger cx62_refuse_delete on business_documents;
delete from business_document_lines;
delete from business_documents where status='draft';
\ir 2026-11-29-CX-62-cancel-prerequisite.down.sql
do $$ begin
  assert to_regprocedure('public.remove_cancelled_order_sale_draft()') is null;
  assert not exists(select 1 from pg_trigger where tgname='remove_cancelled_order_sale_draft');
  assert (select count(*) from admin_audit_logs)=4;
end $$;
select 'CX-62 cancellation prerequisite actual CX-154 integration PG17 checks passed' as result;
