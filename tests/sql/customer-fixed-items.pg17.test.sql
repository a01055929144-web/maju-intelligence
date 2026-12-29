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
\ir ../../docs/sql-drafts/20261213-customer-fixed-items.sql
-- Re-running the draft is safe.
\ir ../../docs/sql-drafts/20261213-customer-fixed-items.sql

do $$
declare c uuid := '00000000-0000-0000-0000-000000000001'; other uuid := '00000000-0000-0000-0000-000000000002';
  customer uuid := '00000000-0000-0000-0000-000000000011'; other_customer uuid := '00000000-0000-0000-0000-000000000012';
  p1 uuid := '00000000-0000-0000-0000-000000000101'; p2 uuid := '00000000-0000-0000-0000-000000000102';
  foreign_p uuid := '00000000-0000-0000-0000-000000000103'; inactive uuid := '00000000-0000-0000-0000-000000000104';
  bad text; items jsonb;
begin
  insert into companies values(c),(other);
  insert into normalized_customers values(c,customer),(c,other_customer);
  insert into product_catalog values(c,p1,true),(c,p2,true),(other,foreign_p,true),(c,inactive,false);
  insert into store_product_preferences(company_id,customer_id,product_id,is_favorite,is_hidden,sort_order) values(c,customer,p1,false,true,9),(c,other_customer,p2,true,false,4);

  items := jsonb_build_array(jsonb_build_object('productId',p2,'defaultQuantity',2.5), jsonb_build_object('productId',p1));
  perform public.save_customer_fixed_items_v1(c,customer,items);
  if (select string_agg(product_id::text||':'||coalesce(default_quantity::text,'-'),',' order by sort_order) from store_product_preferences where company_id=c and customer_id=customer and sort_order is not null)
     <> p2::text||':2.500,'||p1::text||':-' then raise exception 'board wrong'; end if;
  if not (select is_hidden from store_product_preferences where company_id=c and customer_id=customer and product_id=p1) then raise exception 'preference overwritten'; end if;
  if (select sort_order from store_product_preferences where company_id=c and customer_id=other_customer and product_id=p2) <> 4 then raise exception 'other store changed'; end if;

  -- The store reordering its own board keeps the supplier's quantities.
  perform public.save_store_fixed_order_board_v1(c,customer,array[p1,p2]);
  if (select default_quantity from store_product_preferences where company_id=c and customer_id=customer and product_id=p2) <> 2.5 then raise exception 'store reorder lost quantity'; end if;

  foreach bad in array array[
    '{}', 'null', '[1]', '[{"productId":"x"}]', '[{}]',
    format('[{"productId":"%s","defaultQuantity":0}]',p1), format('[{"productId":"%s","defaultQuantity":-1}]',p1),
    format('[{"productId":"%s","defaultQuantity":1.0001}]',p1), format('[{"productId":"%s","defaultQuantity":100001}]',p1),
    format('[{"productId":"%s","defaultQuantity":"3"}]',p1),
    format('[{"productId":"%s"},{"productId":"%s"}]',p1,p1),
    format('[{"productId":"%s"}]',foreign_p), format('[{"productId":"%s"}]',inactive)
  ] loop
    begin
      perform public.save_customer_fixed_items_v1(c,customer,bad::jsonb);
      raise exception 'accepted %', bad;
    exception when others then if sqlerrm not like 'customer_fixed_items_%' then raise; end if; end;
  end loop;
  begin perform public.save_customer_fixed_items_v1(other,customer,'[]'); raise exception 'cross-company store';
  exception when others then if sqlerrm <> 'customer_fixed_items_store_not_found' then raise; end if; end;
  if (select count(*) from store_product_preferences where company_id=c and customer_id=customer and sort_order is not null) <> 2 then raise exception 'rejected call changed board'; end if;

  perform public.save_customer_fixed_items_v1(c,customer,'[]');
  if exists(select 1 from store_product_preferences where company_id=c and customer_id=customer and (sort_order is not null or default_quantity is not null)) then raise exception 'empty did not clear'; end if;
  perform public.save_customer_fixed_items_v1(c,customer,items);
end $$;

do $$ begin
  if has_function_privilege('anon','public.save_customer_fixed_items_v1(uuid,uuid,jsonb)','execute') then raise exception 'anon execute'; end if;
  if has_function_privilege('authenticated','public.save_customer_fixed_items_v1(uuid,uuid,jsonb)','execute') then raise exception 'authenticated execute'; end if;
  if not has_function_privilege('service_role','public.save_customer_fixed_items_v1(uuid,uuid,jsonb)','execute') then raise exception 'service role missing'; end if;
end $$;

-- Down refuses while quantities exist, then removes cleanly.
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/20261213-customer-fixed-items.down.sql
rollback;
\set ON_ERROR_STOP on
do $$ begin
  if to_regprocedure('public.save_customer_fixed_items_v1(uuid,uuid,jsonb)') is null then raise exception 'down ran with data'; end if;
  if not exists(select 1 from public.store_product_preferences where default_quantity = 2.5) then raise exception 'down lost data'; end if;
end $$;
update public.store_product_preferences set default_quantity = null;
\ir ../../docs/sql-drafts/20261213-customer-fixed-items.down.sql
do $$ begin
  if to_regprocedure('public.save_customer_fixed_items_v1(uuid,uuid,jsonb)') is not null then raise exception 'down kept function'; end if;
  if exists(select 1 from information_schema.columns where table_name='store_product_preferences' and column_name='default_quantity') then raise exception 'down kept column'; end if;
end $$;
\echo customer_fixed_items_pg17_pass
