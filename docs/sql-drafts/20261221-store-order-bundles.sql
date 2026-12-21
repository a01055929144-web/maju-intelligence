-- 12/21 매장 "내 묶음"(냉장고·냉동고·상온 창고처럼 점주가 이름 붙인 품목 묶음)과 묶음 안 품목 순서(위치 편집).
-- 스티치 시안 docs/design/stitch/store-order-v2(#2202). Draft only; do not run without DB approval.
-- 묶음은 매장(normalized_customers)마다 따로. 한 품목이 여러 묶음에 들어가도 된다.
-- 읽기·쓰기는 서버(service_role)만: RLS 켜고 정책 없음, anon/authenticated 권한 없음(store_product_preferences와 같은 방식).
begin;
set local lock_timeout = '5s';

create table if not exists public.store_order_bundles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  customer_id uuid not null,
  name text not null constraint store_order_bundles_name_check check (char_length(btrim(name)) between 1 and 30 and name = btrim(name)),
  sort_order integer not null constraint store_order_bundles_sort_check check (sort_order between 0 and 99),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint store_order_bundles_customer_fk foreign key (company_id, customer_id)
    references public.normalized_customers(company_id, id) on delete cascade,
  constraint store_order_bundles_company_id_id_key unique (company_id, id),
  constraint store_order_bundles_name_key unique (company_id, customer_id, name)
);
create index if not exists store_order_bundles_customer_idx on public.store_order_bundles(company_id, customer_id, sort_order);

create table if not exists public.store_order_bundle_items (
  company_id uuid not null,
  bundle_id uuid not null,
  product_id uuid not null,
  sort_order integer not null constraint store_order_bundle_items_sort_check check (sort_order between 0 and 199),
  primary key (bundle_id, product_id),
  constraint store_order_bundle_items_bundle_fk foreign key (company_id, bundle_id)
    references public.store_order_bundles(company_id, id) on delete cascade,
  constraint store_order_bundle_items_product_fk foreign key (company_id, product_id)
    references public.product_catalog(company_id, id) on delete cascade
);
create index if not exists store_order_bundle_items_product_idx on public.store_order_bundle_items(company_id, product_id);

alter table public.store_order_bundles enable row level security;
alter table public.store_order_bundle_items enable row level security;
revoke all on public.store_order_bundles, public.store_order_bundle_items from public, anon, authenticated;
grant select, insert, update, delete on public.store_order_bundles, public.store_order_bundle_items to service_role;

-- 한 매장의 묶음 전체를 한 번에 바꾼다(위치 편집 [완료] = 이 호출 한 번).
-- p_bundles: [{"name": "냉장고", "productIds": [uuid, ...]}, ...] 보이는 순서대로. 빈 배열이면 모두 지움.
-- 품목은 그 회사의 사용 중인 품목만. 묶음 20개·묶음당 품목 200개까지.
create or replace function public.save_store_order_bundles_v1(
  p_company uuid,
  p_customer uuid,
  p_bundles jsonb
) returns void
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  bundle record;
  new_id uuid;
begin
  if p_company is null or p_customer is null or pg_catalog.jsonb_typeof(p_bundles) is distinct from 'array'
     or pg_catalog.jsonb_array_length(p_bundles) > 20 then
    raise exception 'store_order_bundles_invalid';
  end if;

  -- CASE keeps the casts behind the type checks.
  if exists (
    select 1 from pg_catalog.jsonb_array_elements(p_bundles) as input(item)
    where case
      when pg_catalog.jsonb_typeof(input.item) is distinct from 'object' then true
      when pg_catalog.jsonb_typeof(input.item->'name') is distinct from 'string' then true
      when pg_catalog.char_length(pg_catalog.btrim(input.item->>'name')) not between 1 and 30 then true
      when pg_catalog.jsonb_typeof(input.item->'productIds') is distinct from 'array' then true
      when pg_catalog.jsonb_array_length(input.item->'productIds') > 200 then true
      else exists (
        select 1 from pg_catalog.jsonb_array_elements(input.item->'productIds') as p(value)
        where pg_catalog.jsonb_typeof(p.value) is distinct from 'string'
           or (p.value #>> '{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    end
  ) then raise exception 'store_order_bundles_invalid'; end if;

  -- 이름 중복(앞뒤 공백 무시)·한 묶음 안 같은 품목 두 번은 거절.
  if (select pg_catalog.count(*) <> pg_catalog.count(distinct pg_catalog.btrim(input.item->>'name'))
        from pg_catalog.jsonb_array_elements(p_bundles) as input(item))
     or exists (
       select 1 from pg_catalog.jsonb_array_elements(p_bundles) as input(item)
       where (select pg_catalog.count(*) <> pg_catalog.count(distinct (p.value #>> '{}')::uuid)
                from pg_catalog.jsonb_array_elements(input.item->'productIds') as p(value))) then
    raise exception 'store_order_bundles_invalid';
  end if;

  -- 같은 매장 저장(고정 주문판·즐겨찾기)과 같은 줄 잠금으로 동시에 저장해도 섞이지 않는다.
  perform 1 from public.normalized_customers
   where company_id = p_company and id = p_customer
   for update;
  if not found then raise exception 'store_order_bundles_store_not_found'; end if;

  if exists (
    select 1 from pg_catalog.jsonb_array_elements(p_bundles) as input(item),
                  pg_catalog.jsonb_array_elements(input.item->'productIds') as p(value)
    where not exists (
      select 1 from public.product_catalog catalog
      where catalog.company_id = p_company and catalog.id = (p.value #>> '{}')::uuid and catalog.is_active = true)
  ) then raise exception 'store_order_bundles_product_not_found'; end if;

  delete from public.store_order_bundles where company_id = p_company and customer_id = p_customer;

  for bundle in
    select pg_catalog.btrim(input.item->>'name') as name, input.item->'productIds' as product_ids, (input.ordinal - 1)::integer as position
      from pg_catalog.jsonb_array_elements(p_bundles) with ordinality as input(item, ordinal)
  loop
    insert into public.store_order_bundles(company_id, customer_id, name, sort_order)
    values (p_company, p_customer, bundle.name, bundle.position)
    returning id into new_id;
    insert into public.store_order_bundle_items(company_id, bundle_id, product_id, sort_order)
    select p_company, new_id, (p.value #>> '{}')::uuid, (p.ordinal - 1)::integer
      from pg_catalog.jsonb_array_elements(bundle.product_ids) with ordinality as p(value, ordinal);
  end loop;
end;
$function$;

revoke all on function public.save_store_order_bundles_v1(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_store_order_bundles_v1(uuid, uuid, jsonb) to service_role;

commit;
