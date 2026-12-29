-- Supplier-side fixed items per store. Draft only; do not run without DB approval.
-- Reuses store_product_preferences. Board = rows with sort_order; default_quantity is valid only on those rows.
begin;

alter table public.store_product_preferences
  add column if not exists default_quantity numeric(14,3)
  constraint store_product_preferences_default_quantity_check
  check (default_quantity > 0 and default_quantity <= 100000);

-- Replaces one store's board. p_items: [{"productId": uuid, "defaultQuantity": number|null}] in display order.
create or replace function public.save_customer_fixed_items_v1(
  p_company uuid,
  p_customer uuid,
  p_items jsonb
) returns void
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if p_company is null or p_customer is null or pg_catalog.jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'customer_fixed_items_invalid';
  end if;
  if pg_catalog.jsonb_array_length(p_items) > 100 then raise exception 'customer_fixed_items_invalid'; end if;

  -- CASE keeps the casts behind the type checks.
  if exists (
    select 1 from pg_catalog.jsonb_array_elements(p_items) as input(item)
    where case
      when pg_catalog.jsonb_typeof(input.item) is distinct from 'object' then true
      when coalesce(input.item->>'productId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then true
      when coalesce(pg_catalog.jsonb_typeof(input.item->'defaultQuantity'), 'null') = 'null' then false
      when pg_catalog.jsonb_typeof(input.item->'defaultQuantity') <> 'number' then true
      else (input.item->>'defaultQuantity')::numeric <= 0
        or (input.item->>'defaultQuantity')::numeric > 100000
        or (input.item->>'defaultQuantity')::numeric <> pg_catalog.round((input.item->>'defaultQuantity')::numeric, 3)
    end
  ) then raise exception 'customer_fixed_items_invalid'; end if;

  if (select pg_catalog.count(*) <> pg_catalog.count(distinct (input.item->>'productId')::uuid)
        from pg_catalog.jsonb_array_elements(p_items) as input(item)) then
    raise exception 'customer_fixed_items_invalid';
  end if;

  -- Same row lock as save_store_fixed_order_board_v1, so store and supplier saves never interleave.
  perform 1 from public.normalized_customers
   where company_id = p_company and id = p_customer
   for update;
  if not found then raise exception 'customer_fixed_items_store_not_found'; end if;

  if exists (
    select 1 from pg_catalog.jsonb_array_elements(p_items) as input(item)
    where not exists (
      select 1 from public.product_catalog catalog
      where catalog.company_id = p_company and catalog.id = (input.item->>'productId')::uuid and catalog.is_active = true
    )
  ) then raise exception 'customer_fixed_items_product_not_found'; end if;

  update public.store_product_preferences
     set sort_order = null, default_quantity = null, updated_at = pg_catalog.now()
   where company_id = p_company and customer_id = p_customer
     and (sort_order is not null or default_quantity is not null);

  insert into public.store_product_preferences(company_id, customer_id, product_id, sort_order, default_quantity, updated_at)
  select p_company, p_customer, (input.item->>'productId')::uuid, input.ordinal - 1,
         (input.item->>'defaultQuantity')::numeric, pg_catalog.now()
    from pg_catalog.jsonb_array_elements(p_items) with ordinality as input(item, ordinal)
  on conflict (company_id, customer_id, product_id) do update
    set sort_order = excluded.sort_order, default_quantity = excluded.default_quantity, updated_at = excluded.updated_at;
end;
$function$;

revoke all on function public.save_customer_fixed_items_v1(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_customer_fixed_items_v1(uuid, uuid, jsonb) to service_role;

commit;
