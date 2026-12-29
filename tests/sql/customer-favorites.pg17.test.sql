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
\ir ../../docs/sql-drafts/20261214-customer-favorites.sql
-- Re-running the draft is safe.
\ir ../../docs/sql-drafts/20261214-customer-favorites.sql

do $$
declare c uuid := '00000000-0000-0000-0000-000000000001';
  customer uuid := '00000000-0000-0000-0000-000000000011'; other_customer uuid := '00000000-0000-0000-0000-000000000012';
  p1 uuid := '00000000-0000-0000-0000-000000000101'; p2 uuid := '00000000-0000-0000-0000-000000000102';
  p3 uuid := '00000000-0000-0000-0000-000000000103'; own uuid := '00000000-0000-0000-0000-000000000104';
begin
  insert into companies values(c);
  insert into normalized_customers values(c,customer),(c,other_customer);
  insert into product_catalog values(c,p1,true),(c,p2,true),(c,p3,true),(c,own,true);
  -- p1 hidden by the store; own = store's own ★ (no sort_order); other store untouched.
  insert into store_product_preferences(company_id,customer_id,product_id,is_favorite,is_hidden,sort_order) values
    (c,customer,p1,false,true,null),(c,customer,own,true,false,null),(c,other_customer,p2,false,false,0);

  perform public.save_customer_favorites_v2(c,customer,jsonb_build_array(jsonb_build_object('productId',p2,'defaultQuantity',3),jsonb_build_object('productId',p1)));
  if (select string_agg(product_id::text||':'||is_favorite||':'||is_hidden,',' order by sort_order) from store_product_preferences where company_id=c and customer_id=customer and sort_order is not null)
     <> p2::text||':true:false,'||p1::text||':true:false' then raise exception 'list not starred'; end if;
  if not (select is_favorite from store_product_preferences where company_id=c and customer_id=customer and product_id=own) then raise exception 'store own star lost'; end if;
  if (select is_favorite from store_product_preferences where company_id=c and customer_id=other_customer and product_id=p2) then raise exception 'other store changed'; end if;

  -- Removing p1 removes its ★; adding p3 stars it; own ★ stays.
  perform public.save_customer_favorites_v2(c,customer,jsonb_build_array(jsonb_build_object('productId',p3),jsonb_build_object('productId',p2)));
  if (select is_favorite from store_product_preferences where company_id=c and customer_id=customer and product_id=p1) then raise exception 'removed kept star'; end if;
  if not (select is_favorite from store_product_preferences where company_id=c and customer_id=customer and product_id=p3) then raise exception 'new not starred'; end if;
  if (select default_quantity from store_product_preferences where company_id=c and customer_id=customer and product_id=p2) <> 3 then raise exception 'quantity lost'; end if;
  if not (select is_favorite from store_product_preferences where company_id=c and customer_id=customer and product_id=own) then raise exception 'store own star lost 2'; end if;

  -- Invalid input changes nothing (v1 validation).
  begin perform public.save_customer_favorites_v2(c,customer,'[{"productId":"x"}]'); raise exception 'accepted bad';
  exception when others then if sqlerrm not like 'customer_fixed_items_%' then raise; end if; end;
  if (select count(*) from store_product_preferences where company_id=c and customer_id=customer and is_favorite) <> 3 then raise exception 'bad call changed stars'; end if;

  -- Empty list clears the supplier list's ★ only.
  perform public.save_customer_favorites_v2(c,customer,'[]');
  if (select string_agg(product_id::text,',') from store_product_preferences where company_id=c and customer_id=customer and is_favorite) <> own::text then raise exception 'empty wrong'; end if;
end $$;

do $$ begin
  if has_function_privilege('anon','public.save_customer_favorites_v2(uuid,uuid,jsonb)','execute') then raise exception 'anon execute'; end if;
  if has_function_privilege('authenticated','public.save_customer_favorites_v2(uuid,uuid,jsonb)','execute') then raise exception 'authenticated execute'; end if;
  if not has_function_privilege('service_role','public.save_customer_favorites_v2(uuid,uuid,jsonb)','execute') then raise exception 'service role missing'; end if;
end $$;

\ir ../../docs/sql-drafts/20261214-customer-favorites.down.sql
do $$ begin
  if to_regprocedure('public.save_customer_favorites_v2(uuid,uuid,jsonb)') is not null then raise exception 'down kept function'; end if;
  if to_regprocedure('public.save_customer_fixed_items_v1(uuid,uuid,jsonb)') is null then raise exception 'down dropped v1'; end if;
end $$;
\echo customer_favorites_pg17_pass
