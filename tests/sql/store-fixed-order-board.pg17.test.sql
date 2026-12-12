\set ON_ERROR_STOP on
do $$ begin if current_setting('server_version_num')::int / 10000 <> 17 then raise exception 'pg17_required'; end if; end $$;
create table public.companies(id uuid primary key);
create table public.normalized_customers(company_id uuid not null, id uuid not null, primary key(company_id,id));
create table public.product_catalog(company_id uuid not null, id uuid not null, is_active boolean not null default true, primary key(company_id,id));
create table public.store_product_preferences(company_id uuid not null, customer_id uuid not null, product_id uuid not null, is_favorite boolean not null default false, is_hidden boolean not null default false, will_not_order boolean not null default false, sort_order integer, updated_at timestamptz not null default now(), primary key(company_id,customer_id,product_id));
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end $$;
\ir ../../docs/sql-drafts/20261204-store-fixed-order-board.sql
create extension dblink;

do $$
declare c uuid := '00000000-0000-0000-0000-000000000001'; other uuid := '00000000-0000-0000-0000-000000000002';
  customer uuid := '00000000-0000-0000-0000-000000000011'; other_customer uuid := '00000000-0000-0000-0000-000000000012';
  p1 uuid := '00000000-0000-0000-0000-000000000101'; p2 uuid := '00000000-0000-0000-0000-000000000102';
begin
  insert into companies values(c),(other);
  insert into normalized_customers values(c,customer),(c,other_customer);
  insert into product_catalog values(c,p1,true),(c,p2,true),(other,'00000000-0000-0000-0000-000000000103',true);
  insert into store_product_preferences(company_id,customer_id,product_id,is_favorite,is_hidden,sort_order) values(c,customer,p1,false,true,9),(c,other_customer,p2,true,false,4);
  perform public.save_store_fixed_order_board_v1(c,customer,array[p2,p1]);
  if (select string_agg(product_id::text,',' order by sort_order) from store_product_preferences where company_id=c and customer_id=customer and sort_order is not null) <> p2::text||','||p1::text then raise exception 'board order wrong'; end if;
  if exists(select 1 from store_product_preferences where company_id=c and customer_id=customer and is_favorite) then raise exception 'favorite changed'; end if;
  if not (select is_hidden from store_product_preferences where company_id=c and customer_id=customer and product_id=p1) then raise exception 'existing preference overwritten'; end if;
  if (select sort_order from store_product_preferences where company_id=c and customer_id=other_customer and product_id=p2) <> 4 then raise exception 'other store changed'; end if;
  begin perform public.save_store_fixed_order_board_v1(c,customer,array[p1,p1]); raise exception 'duplicate accepted'; exception when others then if sqlerrm='duplicate accepted' then raise; end if; end;
  begin perform public.save_store_fixed_order_board_v1(c,customer,array['00000000-0000-0000-0000-000000000103'::uuid]); raise exception 'cross-company accepted'; exception when others then if sqlerrm='cross-company accepted' then raise; end if; end;
end $$;

create function public.test_save_fixed_board_slow(p_company uuid, p_customer uuid, p_products uuid[]) returns void
language plpgsql set search_path='' as $test$
begin
  perform 1 from public.normalized_customers where company_id=p_company and id=p_customer for update;
  perform pg_catalog.pg_sleep(1);
  perform public.save_store_fixed_order_board_v1(p_company,p_customer,p_products);
end;
$test$;

do $$
declare c constant uuid:='00000000-0000-0000-0000-000000000001'; customer constant uuid:='00000000-0000-0000-0000-000000000011';
  p1 constant uuid:='00000000-0000-0000-0000-000000000101'; p2 constant uuid:='00000000-0000-0000-0000-000000000102';
  connection text:=format('dbname=%I',current_database()); final_order text;
begin
  perform dblink_connect('board_writer_1',connection);
  perform dblink_connect('board_writer_2',connection);
  perform dblink_send_query('board_writer_1',format('select public.test_save_fixed_board_slow(%L,%L,array[%L::uuid,%L::uuid])',c,customer,p1,p2));
  perform pg_sleep(0.1);
  perform dblink_send_query('board_writer_2',format('select public.save_store_fixed_order_board_v1(%L,%L,array[%L::uuid,%L::uuid])',c,customer,p2,p1));
  while dblink_is_busy('board_writer_1')=1 or dblink_is_busy('board_writer_2')=1 loop perform pg_sleep(0.05); end loop;
  perform * from dblink_get_result('board_writer_1') as result(value text);
  perform * from dblink_get_result('board_writer_2') as result(value text);
  perform dblink_disconnect('board_writer_1'); perform dblink_disconnect('board_writer_2');
  select string_agg(product_id::text,',' order by sort_order) into final_order from store_product_preferences where company_id=c and customer_id=customer and sort_order is not null;
  if final_order <> p2::text||','||p1::text or (select count(*) from store_product_preferences where company_id=c and customer_id=customer and sort_order in(0,1))<>2 then raise exception 'concurrent partial board %',final_order; end if;
  if (select sort_order from store_product_preferences where company_id=c and customer_id='00000000-0000-0000-0000-000000000012' and product_id=p2)<>4 then raise exception 'concurrent cross-store write'; end if;
  if exists(select 1 from store_product_preferences where company_id=c and customer_id=customer and is_favorite) or not (select is_hidden from store_product_preferences where company_id=c and customer_id=customer and product_id=p1) then raise exception 'concurrent preference overwrite'; end if;
end $$;

drop function public.test_save_fixed_board_slow(uuid,uuid,uuid[]);

do $$ begin
  if has_function_privilege('anon','public.save_store_fixed_order_board_v1(uuid,uuid,uuid[])','execute') then raise exception 'anon execute'; end if;
  if has_function_privilege('authenticated','public.save_store_fixed_order_board_v1(uuid,uuid,uuid[])','execute') then raise exception 'authenticated execute'; end if;
  if not has_function_privilege('service_role','public.save_store_fixed_order_board_v1(uuid,uuid,uuid[])','execute') then raise exception 'service role missing'; end if;
end $$;

\ir ../../docs/sql-drafts/20261204-store-fixed-order-board.down.sql
do $$ begin if to_regprocedure('public.save_store_fixed_order_board_v1(uuid,uuid,uuid[])') is not null then raise exception 'down failed'; end if; end $$;
