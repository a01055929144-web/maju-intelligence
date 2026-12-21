\set ON_ERROR_STOP on
-- 12/21 매장 내 묶음 초안(docs/sql-drafts/20261221-store-order-bundles*.sql) 시험. 버리는 PG17 DB에서만.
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

\ir ../../docs/sql-drafts/20261221-store-order-bundles.sql
-- 두 번 적용해도 된다.
\ir ../../docs/sql-drafts/20261221-store-order-bundles.sql

do $$
declare
  c constant uuid := '00000000-0000-4000-8000-000000000001';
  s constant uuid := '30000000-0000-4000-8000-000000000001';
  other constant uuid := '30000000-0000-4000-8000-000000000002';
  p1 constant text := '60000000-0000-4000-8000-000000000001';
  p2 constant text := '60000000-0000-4000-8000-000000000002';
  got text;
  codes constant text[] := array['store_order_bundles_product_not_found','store_order_bundles_product_not_found','store_order_bundles_invalid','store_order_bundles_invalid',
    'store_order_bundles_invalid','store_order_bundles_invalid','store_order_bundles_invalid','store_order_bundles_invalid','store_order_bundles_invalid'];
  payloads constant text[] := array[
    '[{"name":"a","productIds":["60000000-0000-4000-8000-000000000003"]}]',
    '[{"name":"a","productIds":["60000000-0000-4000-8000-000000000009"]}]',
    '[{"name":"a","productIds":[]},{"name":" a","productIds":[]}]',
    '[{"name":"  ","productIds":[]}]',
    '[{"name":"1234567890123456789012345678901","productIds":[]}]',
    '[{"name":"a","productIds":["60000000-0000-4000-8000-000000000001","60000000-0000-4000-8000-000000000001"]}]',
    '[{"name":"a","productIds":["x"]}]',
    '[{"name":1,"productIds":[]}]',
    '{"name":"a"}'];
begin
  -- 저장: 순서대로, 한 품목이 두 묶음에.
  perform public.save_store_order_bundles_v1(c, s, pg_catalog.jsonb_build_array(
    pg_catalog.jsonb_build_object('name', ' 냉장고 ', 'productIds', pg_catalog.jsonb_build_array(p2, p1)),
    pg_catalog.jsonb_build_object('name', '자주 쓰는 것', 'productIds', pg_catalog.jsonb_build_array(p1)),
    pg_catalog.jsonb_build_object('name', '빈 묶음', 'productIds', '[]'::jsonb)));
  select string_agg(b.sort_order || ':' || b.name || ':' || coalesce((select string_agg(i.product_id::text, ',' order by i.sort_order) from public.store_order_bundle_items i where i.bundle_id = b.id), '-'), '|' order by b.sort_order)
    into got from public.store_order_bundles b where b.company_id = c and b.customer_id = s;
  if got <> '0:냉장고:' || p2 || ',' || p1 || '|1:자주 쓰는 것:' || p1 || '|2:빈 묶음:-' then raise exception 'bundles_save %', got; end if;

  -- 다른 매장은 건드리지 않는다.
  perform public.save_store_order_bundles_v1(c, other, pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('name', '냉동고', 'productIds', pg_catalog.jsonb_build_array(p2))));
  -- 다시 저장 = 전부 바꿈(순서 바꾸기·이름 바꾸기·삭제).
  perform public.save_store_order_bundles_v1(c, s, pg_catalog.jsonb_build_array(
    pg_catalog.jsonb_build_object('name', '상온 창고', 'productIds', pg_catalog.jsonb_build_array(p1, p2))));
  if (select count(*) from public.store_order_bundles where company_id = c and customer_id = s) <> 1
     or (select count(*) from public.store_order_bundle_items i join public.store_order_bundles b on b.id = i.bundle_id where b.customer_id = s) <> 2
     or (select count(*) from public.store_order_bundles where customer_id = other) <> 1 then raise exception 'bundles_replace'; end if;
  -- 빈 배열 = 모두 지움.
  perform public.save_store_order_bundles_v1(c, s, '[]'::jsonb);
  if exists (select 1 from public.store_order_bundles where customer_id = s) then raise exception 'bundles_clear'; end if;

  -- 거절: 쉬는 품목, 다른 회사 품목, 다른 회사 매장, 이름 중복·빈 이름·30자 넘음, 같은 품목 두 번, 잘못된 모양, 묶음 21개.
  for i in 1 .. array_length(codes, 1) loop
    begin
      perform public.save_store_order_bundles_v1(c, s, payloads[i]::jsonb);
      raise exception 'bundles_should_fail %', payloads[i];
    exception when raise_exception then
      if sqlerrm <> codes[i] then raise exception 'bundles_wrong_error % got %', payloads[i], sqlerrm; end if;
    end;
  end loop;
  begin
    perform public.save_store_order_bundles_v1('00000000-0000-4000-8000-000000000002', s, '[]'::jsonb);
    raise exception 'bundles_cross_company';
  exception when raise_exception then if sqlerrm <> 'store_order_bundles_store_not_found' then raise; end if; end;
  begin
    perform public.save_store_order_bundles_v1(c, s, (select jsonb_agg(jsonb_build_object('name', 'b' || g, 'productIds', '[]'::jsonb)) from generate_series(1, 21) g));
    raise exception 'bundles_limit';
  exception when raise_exception then if sqlerrm <> 'store_order_bundles_invalid' then raise; end if; end;

  -- 품목·매장이 지워지면 함께 지워진다.
  delete from public.product_catalog where id = p2::uuid;
  if exists (select 1 from public.store_order_bundle_items where product_id = p2::uuid) then raise exception 'bundles_product_cascade'; end if;
  delete from public.normalized_customers where id = other;
  if exists (select 1 from public.store_order_bundles where customer_id = other) then raise exception 'bundles_store_cascade'; end if;
end $$;

-- 권한: 서버만.
do $$ begin
  if has_function_privilege('anon', 'public.save_store_order_bundles_v1(uuid,uuid,jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.save_store_order_bundles_v1(uuid,uuid,jsonb)', 'execute')
     or not has_function_privilege('service_role', 'public.save_store_order_bundles_v1(uuid,uuid,jsonb)', 'execute')
     or has_table_privilege('anon', 'public.store_order_bundles', 'select')
     or has_table_privilege('authenticated', 'public.store_order_bundle_items', 'select')
     or not (select relrowsecurity from pg_class where oid = 'public.store_order_bundles'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.store_order_bundle_items'::regclass)
  then raise exception 'bundles_acl'; end if;
end $$;

-- down: 자료가 있으면 멈추고, 비우면 지워진다.
insert into public.store_order_bundles(company_id, customer_id, name, sort_order) values ('00000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '남은 묶음', 0);
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/20261221-store-order-bundles.down.sql
\set ON_ERROR_STOP on
rollback;
do $$ begin if to_regclass('public.store_order_bundles') is null then raise exception 'bundles_down_ran_with_data'; end if; end $$;
delete from public.store_order_bundles;
\ir ../../docs/sql-drafts/20261221-store-order-bundles.down.sql
do $$ begin
  if to_regclass('public.store_order_bundles') is not null or to_regclass('public.store_order_bundle_items') is not null
     or to_regprocedure('public.save_store_order_bundles_v1(uuid,uuid,jsonb)') is not null then raise exception 'bundles_down'; end if;
end $$;
select 'store order bundles PG17 ok' as result;
