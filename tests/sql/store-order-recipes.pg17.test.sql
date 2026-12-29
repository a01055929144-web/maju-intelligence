\set ON_ERROR_STOP on
-- 12/21 매장 레시피 초안(docs/sql-drafts/20261221-store-order-recipes*.sql) 시험. 버리는 PG17 DB에서만.
do $$ begin if current_setting('server_version_num')::int / 10000 <> 17 then raise exception 'pg17_required'; end if; end $$;
create extension if not exists pgcrypto;
create table public.companies(id uuid primary key);
create table public.normalized_customers(company_id uuid not null references public.companies(id), id uuid primary key, unique(company_id,id));
create table public.product_catalog(company_id uuid not null references public.companies(id), id uuid primary key, is_active boolean not null default true, unique(company_id,id));
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end $$;
insert into public.companies values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into public.normalized_customers values
  ('00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002'),
  ('00000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000009');
insert into public.product_catalog values
  ('00000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001',true),
  ('00000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000002',true),
  ('00000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000003',false),
  ('00000000-0000-4000-8000-000000000002','60000000-0000-4000-8000-000000000009',true);

\ir ../../docs/sql-drafts/20261221-store-order-recipes.sql
\ir ../../docs/sql-drafts/20261221-store-order-recipes.sql

do $$
declare
  c constant uuid := '00000000-0000-4000-8000-000000000001';
  s constant uuid := '30000000-0000-4000-8000-000000000001';
  other constant uuid := '30000000-0000-4000-8000-000000000002';
  p1 constant text := '60000000-0000-4000-8000-000000000001';
  p2 constant text := '60000000-0000-4000-8000-000000000002';
  got text;
  codes constant text[] := array['store_order_recipes_product_not_found','store_order_recipes_product_not_found','store_order_recipes_invalid','store_order_recipes_invalid',
    'store_order_recipes_invalid','store_order_recipes_invalid','store_order_recipes_invalid','store_order_recipes_invalid','store_order_recipes_invalid','store_order_recipes_invalid'];
  payloads constant text[] := array[
    '[{"name":"a","items":[{"productId":"60000000-0000-4000-8000-000000000003","quantity":1}]}]',
    '[{"name":"a","items":[{"productId":"60000000-0000-4000-8000-000000000009","quantity":1}]}]',
    '[{"name":"a","items":[]}]',
    '[{"name":"a","items":[{"productId":"60000000-0000-4000-8000-000000000001","quantity":0}]}]',
    '[{"name":"a","items":[{"productId":"60000000-0000-4000-8000-000000000001","quantity":1.2345}]}]',
    '[{"name":"a","items":[{"productId":"60000000-0000-4000-8000-000000000001","quantity":"1"}]}]',
    '[{"name":"a","items":[{"productId":"60000000-0000-4000-8000-000000000001","quantity":1},{"productId":"60000000-0000-4000-8000-000000000001","quantity":2}]}]',
    '[{"name":"a","items":[{"productId":"60000000-0000-4000-8000-000000000001","quantity":1}]},{"name":" a","items":[{"productId":"60000000-0000-4000-8000-000000000001","quantity":1}]}]',
    '[{"name":"a","category":5,"items":[{"productId":"60000000-0000-4000-8000-000000000001","quantity":1}]}]',
    '{"name":"a"}'];
begin
  perform public.save_store_order_recipes_v1(c, s, jsonb_build_array(
    jsonb_build_object('name', ' 김치찌개 세트 ', 'category', '찌개·국', 'items', jsonb_build_array(jsonb_build_object('productId', p2, 'quantity', 2), jsonb_build_object('productId', p1, 'quantity', 0.5))),
    jsonb_build_object('name', '튀김 세트', 'items', jsonb_build_array(jsonb_build_object('productId', p1, 'quantity', 1)))));
  select string_agg(r.sort_order || ':' || r.name || ':' || coalesce(r.category, '-') || ':' ||
           (select string_agg(i.product_id::text || 'x' || i.quantity::text, ',' order by i.sort_order) from public.store_order_recipe_items i where i.recipe_id = r.id), '|' order by r.sort_order)
    into got from public.store_order_recipes r where r.company_id = c and r.customer_id = s;
  if got <> '0:김치찌개 세트:찌개·국:' || p2 || 'x2.000,' || p1 || 'x0.500|1:튀김 세트:-:' || p1 || 'x1.000' then raise exception 'recipes_save %', got; end if;

  perform public.save_store_order_recipes_v1(c, other, jsonb_build_array(jsonb_build_object('name', '반찬', 'items', jsonb_build_array(jsonb_build_object('productId', p2, 'quantity', 1)))));
  perform public.save_store_order_recipes_v1(c, s, '[]'::jsonb);
  if exists (select 1 from public.store_order_recipes where customer_id = s) or (select count(*) from public.store_order_recipes where customer_id = other) <> 1
    then raise exception 'recipes_replace'; end if;

  for i in 1 .. array_length(codes, 1) loop
    begin
      perform public.save_store_order_recipes_v1(c, s, payloads[i]::jsonb);
      raise exception 'recipes_should_fail %', payloads[i];
    exception when raise_exception then
      if sqlerrm <> codes[i] then raise exception 'recipes_wrong_error % got %', payloads[i], sqlerrm; end if;
    end;
  end loop;
  begin
    perform public.save_store_order_recipes_v1('00000000-0000-4000-8000-000000000002', s, '[]'::jsonb);
    raise exception 'recipes_cross_company';
  exception when raise_exception then if sqlerrm <> 'store_order_recipes_store_not_found' then raise; end if; end;
  begin
    perform public.save_store_order_recipes_v1(c, s, (select jsonb_agg(jsonb_build_object('name', 'r' || g, 'items', jsonb_build_array(jsonb_build_object('productId', p1, 'quantity', 1)))) from generate_series(1, 31) g));
    raise exception 'recipes_limit';
  exception when raise_exception then if sqlerrm <> 'store_order_recipes_invalid' then raise; end if; end;

  delete from public.product_catalog where id = p2::uuid;
  if exists (select 1 from public.store_order_recipe_items where product_id = p2::uuid) then raise exception 'recipes_product_cascade'; end if;
  delete from public.normalized_customers where id = other;
  if exists (select 1 from public.store_order_recipes where customer_id = other) then raise exception 'recipes_store_cascade'; end if;
end $$;

do $$ begin
  if has_function_privilege('anon', 'public.save_store_order_recipes_v1(uuid,uuid,jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.save_store_order_recipes_v1(uuid,uuid,jsonb)', 'execute')
     or not has_function_privilege('service_role', 'public.save_store_order_recipes_v1(uuid,uuid,jsonb)', 'execute')
     or has_table_privilege('anon', 'public.store_order_recipes', 'select')
     or has_table_privilege('authenticated', 'public.store_order_recipe_items', 'select')
     or not (select relrowsecurity from pg_class where oid = 'public.store_order_recipes'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.store_order_recipe_items'::regclass)
  then raise exception 'recipes_acl'; end if;
end $$;

insert into public.store_order_recipes(company_id, customer_id, name, sort_order) values ('00000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '남은 레시피', 0);
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/20261221-store-order-recipes.down.sql
\set ON_ERROR_STOP on
rollback;
do $$ begin if to_regclass('public.store_order_recipes') is null then raise exception 'recipes_down_ran_with_data'; end if; end $$;
delete from public.store_order_recipes;
\ir ../../docs/sql-drafts/20261221-store-order-recipes.down.sql
do $$ begin
  if to_regclass('public.store_order_recipes') is not null or to_regclass('public.store_order_recipe_items') is not null
     or to_regprocedure('public.save_store_order_recipes_v1(uuid,uuid,jsonb)') is not null then raise exception 'recipes_down'; end if;
end $$;
select 'store order recipes PG17 ok' as result;
