\set ON_ERROR_STOP on
select current_setting('server_version_num')::integer between 170000 and 179999 as is_pg17 \gset
\if :is_pg17
\else
  \quit 1
\endif
create extension if not exists pgcrypto;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end $$;
create table public.companies(id uuid primary key);
create table public.app_users(id uuid primary key);
create table public.normalized_customers(id uuid primary key,company_id uuid not null,unique(company_id,id));
create table public.route_plan_confirmations(
  id uuid primary key default gen_random_uuid(),company_id uuid not null,driver_name text not null,route_date date not null,
  customer_ids jsonb not null default '[]',confirmed_by text,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
  unique(company_id,driver_name,route_date)
);
\ir ../../docs/sql-drafts/2026-11-30-CX-162-delivery-route-import.sql
insert into companies values('10000000-0000-4000-8000-000000000001'),('10000000-0000-4000-8000-000000000002');
insert into normalized_customers values
  ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001'),
  ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002'),
  ('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001');
select * from confirm_delivery_route_import(
  '10000000-0000-4000-8000-000000000001',repeat('c',64),'ecount.xlsx',current_date,'{}',
  '[{"row_number":1,"row_key":"ecount:1","raw_data":{"단가":"3000","부가세":"300"},"customer_id":"20000000-0000-4000-8000-000000000001","match_key":"name:홍곱창","match_method":"name","product_name":"양파","specification":"15kg","quantity":2,"unit":"망","unit_price":"3000","vat":"300"}]',
  '[{"driverName":"기사 A","customerIds":["20000000-0000-4000-8000-000000000001"]}]','tester'
);
select * from confirm_delivery_route_import(
  '10000000-0000-4000-8000-000000000001',repeat('c',64),'ecount.xlsx',current_date,'{}',
  '[{"row_number":1,"row_key":"ecount:1","raw_data":{"단가":"3000","부가세":"300"},"customer_id":"20000000-0000-4000-8000-000000000001","match_key":"name:홍곱창","match_method":"name","product_name":"양파","specification":"15kg","quantity":2,"unit":"망","unit_price":"3000","vat":"300"}]',
  '[{"driverName":"기사 A","customerIds":["20000000-0000-4000-8000-000000000001"]}]','tester'
);
select * from confirm_delivery_route_import(
  '10000000-0000-4000-8000-000000000001',repeat('d',64),'ecount-extra.xlsx',current_date,'{}',
  '[{"row_number":1,"row_key":"ecount-extra:1","raw_data":{},"customer_id":"20000000-0000-4000-8000-000000000003","match_key":"name:김식당","match_method":"name","product_name":"감자","quantity":1,"unit":"박스"}]',
  '[{"driverName":"기사 B","customerIds":["20000000-0000-4000-8000-000000000003"]}]','tester'
);
do $$ begin
  if (select count(*) from delivery_route_import_batches where file_hash=repeat('c',64))<>1
    or (select count(*) from delivery_route_import_rows where row_key='ecount:1')<>1
    or (select customer_ids from route_plan_confirmations where driver_name='기사 A')<>'["20000000-0000-4000-8000-000000000001"]'::jsonb
    or (select customer_ids from route_plan_confirmations where driver_name='기사 B')<>'["20000000-0000-4000-8000-000000000003"]'::jsonb
    or (select unit_price from delivery_route_import_rows where row_key='ecount:1')<>'3000'
    or (select vat from delivery_route_import_rows where row_key='ecount:1')<>'300' then
    raise exception 'atomic_import_confirmation_not_idempotent';
  end if;
end $$;
insert into delivery_route_import_batches(company_id,file_hash,original_filename,delivery_date,mapping)
values
  ('10000000-0000-4000-8000-000000000001',repeat('a',64),'orders.xlsx',current_date,'{}'),
  ('10000000-0000-4000-8000-000000000002',repeat('a',64),'orders.xlsx',current_date,'{}');
insert into delivery_route_import_rows(company_id,batch_id,row_number,row_key,raw_data,customer_id,match_key,match_method,match_status,delivery_date)
select company_id,id,1,'row-1','{}',
  case company_id when '10000000-0000-4000-8000-000000000001' then '20000000-0000-4000-8000-000000000001'::uuid else '20000000-0000-4000-8000-000000000002'::uuid end,
  'phone:1','phone','matched',delivery_date
from delivery_route_import_batches;
do $$ begin
  begin
    insert into delivery_route_import_batches(company_id,file_hash,original_filename,delivery_date,mapping)
    values('10000000-0000-4000-8000-000000000001',repeat('a',64),'orders.xlsx',current_date,'{}');
    raise exception 'duplicate_file_allowed';
  exception when unique_violation then null; end;
  begin
    insert into delivery_route_import_match_memory(company_id,match_key,customer_id)
    values('10000000-0000-4000-8000-000000000002','phone:1','20000000-0000-4000-8000-000000000001');
    raise exception 'cross_company_memory_allowed';
  exception when foreign_key_violation then null; end;
  begin
    insert into delivery_route_import_rows(company_id,batch_id,row_number,row_key,raw_data,match_key,match_method,match_status,delivery_date)
    select company_id,id,2,'row-1','{}','phone:2','unmatched','needs_review',delivery_date from delivery_route_import_batches where company_id='10000000-0000-4000-8000-000000000001';
    raise exception 'duplicate_row_allowed';
  exception when unique_violation then null; end;
  begin
    insert into delivery_route_import_rows(company_id,batch_id,row_number,row_key,raw_data,match_key,match_method,match_status,delivery_date)
    select '10000000-0000-4000-8000-000000000002',id,2,'cross-batch','{}','phone:2','unmatched','needs_review',delivery_date from delivery_route_import_batches where company_id='10000000-0000-4000-8000-000000000001';
    raise exception 'cross_company_batch_allowed';
  exception when foreign_key_violation then null; end;
  if has_table_privilege('authenticated','public.delivery_route_import_batches','select')
    or has_table_privilege('authenticated','public.delivery_route_import_rows','select')
    or has_table_privilege('authenticated','public.delivery_route_import_match_memory','select') then
    raise exception 'authenticated_table_access';
  end if;
end $$;

truncate delivery_route_import_rows,delivery_route_import_batches;
truncate route_plan_confirmations;
insert into delivery_route_import_match_memory(company_id,match_key,customer_id)
values('10000000-0000-4000-8000-000000000001','phone:remembered','20000000-0000-4000-8000-000000000001');
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/2026-11-30-CX-162-delivery-route-import.down.sql
\set ON_ERROR_STOP on
do $$ begin
  if to_regclass('public.delivery_route_import_match_memory') is null then raise exception 'down_deleted_match_memory'; end if;
end $$;
truncate delivery_route_import_match_memory;
\ir ../../docs/sql-drafts/2026-11-30-CX-162-delivery-route-import.down.sql
do $$ begin
  if to_regclass('public.delivery_route_import_batches') is not null
    or to_regclass('public.delivery_route_import_rows') is not null
    or to_regclass('public.delivery_route_import_match_memory') is not null then
    raise exception 'empty_down_failed';
  end if;
end $$;
select 'cx162_delivery_route_import_pg17_pass';
