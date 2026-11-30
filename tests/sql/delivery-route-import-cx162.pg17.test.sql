\set ON_ERROR_STOP on
begin;
create extension if not exists pgcrypto;
create table public.companies(id uuid primary key);
create table public.app_users(id uuid primary key);
create table public.normalized_customers(id uuid primary key,company_id uuid not null,unique(company_id,id));
\ir ../../docs/sql-drafts/2026-11-30-CX-162-delivery-route-import.sql
insert into companies values('10000000-0000-4000-8000-000000000001'),('10000000-0000-4000-8000-000000000002');
insert into normalized_customers values('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001');
insert into delivery_route_import_batches(company_id,file_hash,original_filename,delivery_date,mapping)
values('10000000-0000-4000-8000-000000000001',repeat('a',64),'orders.xlsx',current_date,'{}');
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
  if has_table_privilege('authenticated','public.delivery_route_import_rows','select') then raise exception 'authenticated_table_access'; end if;
end $$;
select 'cx162_delivery_route_import_pg17_pass';
rollback;
