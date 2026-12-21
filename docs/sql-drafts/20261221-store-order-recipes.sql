-- 12/21 매장 "레시피"(메뉴 단위로 재료를 한 번에 담기: "김치찌개 세트" 1배 = 한 번 만들 때 쓰는 재료 분량, 점주가 정함).
-- 스티치 시안 docs/design/stitch/store-order-v2(#2202) 레시피 탭. Draft only; do not run without DB approval.
-- 레시피는 매장(normalized_customers)마다 따로. 주문할 때 배수(0.5·1·2·3·5배)·재료별 수량은 그 주문에만 적용하고 원본은 바꾸지 않는다(화면 몫).
-- 읽기·쓰기는 서버(service_role)만: RLS 켜고 정책 없음(store_order_bundles와 같은 방식).
begin;
set local lock_timeout = '5s';

create table if not exists public.store_order_recipes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  customer_id uuid not null,
  name text not null constraint store_order_recipes_name_check check (char_length(btrim(name)) between 1 and 30 and name = btrim(name)),
  category text constraint store_order_recipes_category_check check (category is null or (char_length(btrim(category)) between 1 and 20 and category = btrim(category))),
  sort_order integer not null constraint store_order_recipes_sort_check check (sort_order between 0 and 99),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint store_order_recipes_customer_fk foreign key (company_id, customer_id)
    references public.normalized_customers(company_id, id) on delete cascade,
  constraint store_order_recipes_company_id_id_key unique (company_id, id),
  constraint store_order_recipes_name_key unique (company_id, customer_id, name)
);
create index if not exists store_order_recipes_customer_idx on public.store_order_recipes(company_id, customer_id, sort_order);

create table if not exists public.store_order_recipe_items (
  company_id uuid not null,
  recipe_id uuid not null,
  product_id uuid not null,
  quantity numeric(14,3) not null constraint store_order_recipe_items_quantity_check check (quantity > 0 and quantity <= 100000),
  sort_order integer not null constraint store_order_recipe_items_sort_check check (sort_order between 0 and 49),
  primary key (recipe_id, product_id),
  constraint store_order_recipe_items_recipe_fk foreign key (company_id, recipe_id)
    references public.store_order_recipes(company_id, id) on delete cascade,
  constraint store_order_recipe_items_product_fk foreign key (company_id, product_id)
    references public.product_catalog(company_id, id) on delete cascade
);
create index if not exists store_order_recipe_items_product_idx on public.store_order_recipe_items(company_id, product_id);

alter table public.store_order_recipes enable row level security;
alter table public.store_order_recipe_items enable row level security;
revoke all on public.store_order_recipes, public.store_order_recipe_items from public, anon, authenticated;
grant select, insert, update, delete on public.store_order_recipes, public.store_order_recipe_items to service_role;

-- 한 매장의 레시피 전체를 한 번에 바꾼다.
-- p_recipes: [{"name": "김치찌개 세트", "category": "찌개·국"|null, "items": [{"productId": uuid, "quantity": number}, ...]}, ...] 보이는 순서대로.
-- 레시피 30개·레시피당 재료 50개까지. 수량은 0 초과 100000 이하, 소수 셋째 자리까지.
create or replace function public.save_store_order_recipes_v1(
  p_company uuid,
  p_customer uuid,
  p_recipes jsonb
) returns void
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  recipe record;
  new_id uuid;
begin
  if p_company is null or p_customer is null or pg_catalog.jsonb_typeof(p_recipes) is distinct from 'array'
     or pg_catalog.jsonb_array_length(p_recipes) > 30 then
    raise exception 'store_order_recipes_invalid';
  end if;

  -- CASE keeps the casts behind the type checks.
  if exists (
    select 1 from pg_catalog.jsonb_array_elements(p_recipes) as input(item)
    where case
      when pg_catalog.jsonb_typeof(input.item) is distinct from 'object' then true
      when pg_catalog.jsonb_typeof(input.item->'name') is distinct from 'string' then true
      when pg_catalog.char_length(pg_catalog.btrim(input.item->>'name')) not between 1 and 30 then true
      when coalesce(pg_catalog.jsonb_typeof(input.item->'category'), 'null') not in ('null', 'string') then true
      when pg_catalog.jsonb_typeof(input.item->'category') = 'string'
        and pg_catalog.char_length(pg_catalog.btrim(input.item->>'category')) not between 1 and 20 then true
      when pg_catalog.jsonb_typeof(input.item->'items') is distinct from 'array' then true
      when pg_catalog.jsonb_array_length(input.item->'items') not between 1 and 50 then true
      else exists (
        select 1 from pg_catalog.jsonb_array_elements(input.item->'items') as line(value)
        where case
          when pg_catalog.jsonb_typeof(line.value) is distinct from 'object' then true
          when pg_catalog.jsonb_typeof(line.value->'productId') is distinct from 'string' then true
          when (line.value->>'productId') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then true
          when pg_catalog.jsonb_typeof(line.value->'quantity') is distinct from 'number' then true
          else (line.value->>'quantity')::numeric <= 0
            or (line.value->>'quantity')::numeric > 100000
            or (line.value->>'quantity')::numeric <> pg_catalog.round((line.value->>'quantity')::numeric, 3)
        end)
    end
  ) then raise exception 'store_order_recipes_invalid'; end if;

  if (select pg_catalog.count(*) <> pg_catalog.count(distinct pg_catalog.btrim(input.item->>'name'))
        from pg_catalog.jsonb_array_elements(p_recipes) as input(item))
     or exists (
       select 1 from pg_catalog.jsonb_array_elements(p_recipes) as input(item)
       where (select pg_catalog.count(*) <> pg_catalog.count(distinct (line.value->>'productId')::uuid)
                from pg_catalog.jsonb_array_elements(input.item->'items') as line(value))) then
    raise exception 'store_order_recipes_invalid';
  end if;

  -- 같은 매장 저장(고정 주문판·즐겨찾기·내 묶음)과 같은 줄 잠금.
  perform 1 from public.normalized_customers
   where company_id = p_company and id = p_customer
   for update;
  if not found then raise exception 'store_order_recipes_store_not_found'; end if;

  if exists (
    select 1 from pg_catalog.jsonb_array_elements(p_recipes) as input(item),
                  pg_catalog.jsonb_array_elements(input.item->'items') as line(value)
    where not exists (
      select 1 from public.product_catalog catalog
      where catalog.company_id = p_company and catalog.id = (line.value->>'productId')::uuid and catalog.is_active = true)
  ) then raise exception 'store_order_recipes_product_not_found'; end if;

  delete from public.store_order_recipes where company_id = p_company and customer_id = p_customer;

  for recipe in
    select pg_catalog.btrim(input.item->>'name') as name,
           nullif(pg_catalog.btrim(coalesce(input.item->>'category', '')), '') as category,
           input.item->'items' as items, (input.ordinal - 1)::integer as position
      from pg_catalog.jsonb_array_elements(p_recipes) with ordinality as input(item, ordinal)
  loop
    insert into public.store_order_recipes(company_id, customer_id, name, category, sort_order)
    values (p_company, p_customer, recipe.name, recipe.category, recipe.position)
    returning id into new_id;
    insert into public.store_order_recipe_items(company_id, recipe_id, product_id, quantity, sort_order)
    select p_company, new_id, (line.value->>'productId')::uuid, (line.value->>'quantity')::numeric, (line.ordinal - 1)::integer
      from pg_catalog.jsonb_array_elements(recipe.items) with ordinality as line(value, ordinal);
  end loop;
end;
$function$;

revoke all on function public.save_store_order_recipes_v1(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_store_order_recipes_v1(uuid, uuid, jsonb) to service_role;

commit;
