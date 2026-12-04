-- Fixed store order board. Draft only; do not run without DB approval.
create or replace function public.save_store_fixed_order_board_v1(
  p_company uuid,
  p_customer uuid,
  p_products uuid[]
) returns void
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  product_count integer := coalesce(cardinality(p_products), 0);
begin
  if p_company is null or p_customer is null or p_products is null or product_count > 100 or
     product_count <> (select count(distinct input.product_id) from unnest(p_products) as input(product_id)) then
    raise exception 'fixed_order_board_invalid';
  end if;

  perform 1 from public.normalized_customers
   where company_id = p_company and id = p_customer
   for update;
  if not found then raise exception 'fixed_order_board_store_not_found'; end if;

  if exists (
    select 1 from unnest(p_products) as input(product_id)
    where not exists (
      select 1 from public.product_catalog catalog
      where catalog.company_id = p_company and catalog.id = input.product_id and catalog.is_active = true
    )
  ) then raise exception 'fixed_order_board_product_not_found'; end if;

  update public.store_product_preferences
     set sort_order = null, updated_at = now()
   where company_id = p_company and customer_id = p_customer and sort_order is not null;

  insert into public.store_product_preferences(company_id, customer_id, product_id, is_favorite, sort_order, updated_at)
  select p_company, p_customer, board.product_id, true, board.ordinal - 1, now()
    from unnest(p_products) with ordinality as board(product_id, ordinal)
  on conflict (company_id, customer_id, product_id) do update
    set is_favorite = true, sort_order = excluded.sort_order, updated_at = excluded.updated_at;
end;
$function$;

revoke all on function public.save_store_fixed_order_board_v1(uuid, uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.save_store_fixed_order_board_v1(uuid, uuid, uuid[]) to service_role;
