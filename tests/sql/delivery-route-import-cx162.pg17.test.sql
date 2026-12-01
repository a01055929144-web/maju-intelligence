\set ON_ERROR_STOP on
select current_setting('server_version_num')::integer between 170000 and 179999 as is_pg17 \gset
\if :is_pg17
\else
  \quit 1
\endif
create extension if not exists pgcrypto;
create extension if not exists dblink;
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
    or exists(select 1 from route_plan_confirmations where driver_name='기사 B')
    or (select change_count from delivery_route_import_batches where file_hash=repeat('c',64))<>0
    or (select change_count from delivery_route_import_batches where file_hash=repeat('d',64))<>1
    or (select status from delivery_route_import_batches where file_hash=repeat('d',64))<>'review'
    or (select route_applied from delivery_route_import_batches where file_hash=repeat('d',64))
    or (select count(*) from route_plan_customer_assignments where company_id='10000000-0000-4000-8000-000000000001' and route_date=current_date)<>1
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

select write_route_plan_confirmation(
  '10000000-0000-4000-8000-000000000001','빈 코스 기사',current_date+2,'[]','manual-empty',false);
select * from confirm_delivery_route_import(
  '10000000-0000-4000-8000-000000000001',repeat('f',64),'after-empty-route.xlsx',current_date+2,'{}',
  '[{"row_number":1,"row_key":"empty-route:1","raw_data":{},"customer_id":"20000000-0000-4000-8000-000000000003","match_key":"name:김식당","match_method":"name","product_name":"감자","quantity":1}]',
  '[{"driverName":"후속 기사","customerIds":["20000000-0000-4000-8000-000000000003"]}]','after-empty');
select * from confirm_delivery_route_import(
  '10000000-0000-4000-8000-000000000001',repeat('f',64),'after-empty-route.xlsx',current_date+2,'{}',
  '[{"row_number":1,"row_key":"empty-route:1","raw_data":{},"customer_id":"20000000-0000-4000-8000-000000000003","match_key":"name:김식당","match_method":"name","product_name":"감자","quantity":1}]',
  '[{"driverName":"후속 기사","customerIds":["20000000-0000-4000-8000-000000000003"]}]','after-empty-reupload');
do $$ begin
  if (select status from delivery_route_import_batches where file_hash=repeat('f',64))<>'review'
    or (select change_count from delivery_route_import_batches where file_hash=repeat('f',64))<>1
    or (select route_applied from delivery_route_import_batches where file_hash=repeat('f',64))
    or exists(select 1 from route_plan_confirmations where company_id='10000000-0000-4000-8000-000000000001'
      and route_date=current_date+2 and driver_name='후속 기사')
    or (select customer_ids from route_plan_confirmations where company_id='10000000-0000-4000-8000-000000000001'
      and route_date=current_date+2 and driver_name='빈 코스 기사')<>'[]'::jsonb then
    raise exception 'empty_manual_confirmation_or_review_evidence_was_overwritten';
  end if;
end $$;

select dblink_connect('cx162_a','host=127.0.0.1 user=postgres password=postgres application_name=cx162_a dbname='||current_database());
select dblink_connect('cx162_b','host=127.0.0.1 user=postgres password=postgres application_name=cx162_b dbname='||current_database());
create temp table cx162_concurrency_pids(name text primary key,pid integer not null);
insert into cx162_concurrency_pids select 'a',pid from dblink('cx162_a','select pg_backend_pid()') as result(pid integer);
insert into cx162_concurrency_pids select 'b',pid from dblink('cx162_b','select pg_backend_pid()') as result(pid integer);
select dblink_exec('cx162_a','begin');
select * from dblink('cx162_a',$query$
  select * from confirm_delivery_route_import(
    '10000000-0000-4000-8000-000000000001',repeat('e',64),'import.xlsx',current_date+1,'{}',
    '[{"row_number":1,"row_key":"race-a:1","raw_data":{},"customer_id":"20000000-0000-4000-8000-000000000001","match_key":"name:홍곱창","match_method":"name","product_name":"양파","quantity":1}]',
    '[{"driverName":"경합 기사 A","customerIds":["20000000-0000-4000-8000-000000000001"]}]','race-a')
$query$) as result(result_batch_id uuid,result_row_count integer,result_stop_count integer,result_change_count integer,result_route_applied boolean);
select dblink_send_query('cx162_b',$query$
  select write_route_plan_confirmation(
    '10000000-0000-4000-8000-000000000001','경합 기사 B',current_date+1,
    '["20000000-0000-4000-8000-000000000001"]','race-b',false) is null
$query$);
do $$ declare attempts integer:=0; begin
  while not ((select pg_blocking_pids(pid) from cx162_concurrency_pids where name='b') @>
      array[(select pid from cx162_concurrency_pids where name='a')]) and attempts<100 loop
    attempts:=attempts+1;
    perform pg_sleep(0.01);
  end loop;
  if attempts>=100 then raise exception 'manual_writer_did_not_wait_for_import_writer'; end if;
end $$;
select dblink_exec('cx162_a','commit');
select * from dblink_get_result('cx162_b') as result(completed boolean);
do $$ begin
  if (select count(*) from route_plan_confirmations r,jsonb_array_elements_text(r.customer_ids) customer(id)
      where r.company_id='10000000-0000-4000-8000-000000000001' and r.route_date=current_date+1
        and customer.id='20000000-0000-4000-8000-000000000001')<>1 then
    raise exception 'parallel_import_duplicated_route_stop';
  end if;
  if (select driver_name from route_plan_customer_assignments
      where company_id='10000000-0000-4000-8000-000000000001' and route_date=current_date+1
        and customer_id='20000000-0000-4000-8000-000000000001')<>'경합 기사 B' then
    raise exception 'parallel_manual_writer_did_not_win_after_wait';
  end if;
end $$;
select dblink_disconnect('cx162_a'),dblink_disconnect('cx162_b');

truncate delivery_route_import_rows,delivery_route_import_batches;
truncate route_plan_confirmations;
truncate route_plan_customer_assignments;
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
