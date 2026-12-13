-- S4 즐겨찾기 통일. Draft only; do not run without DB approval.
-- A supplier-set list = the store's favourites (★). sort_order/default_quantity order the favourites.
-- Items removed from the list lose ★. Favourites the store starred itself (no sort_order) are left alone.
-- Needs 20261213-customer-fixed-items.sql (default_quantity, v1).
begin;
set local lock_timeout = '5s';

create or replace function public.save_customer_favorites_v2(
  p_company uuid,
  p_customer uuid,
  p_items jsonb
) returns void
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  prev uuid[];
begin
  -- Rows on the list before this save; v1 clears their sort_order, so capture them first.
  select coalesce(pg_catalog.array_agg(product_id), '{}') into prev
    from public.store_product_preferences
   where company_id = p_company and customer_id = p_customer and sort_order is not null;

  -- v1 validates the input, locks the store row and rewrites sort_order/default_quantity.
  perform public.save_customer_fixed_items_v1(p_company, p_customer, p_items);

  update public.store_product_preferences pref
     set is_favorite = false, updated_at = pg_catalog.now()
   where pref.company_id = p_company and pref.customer_id = p_customer
     and pref.sort_order is null and pref.is_favorite
     and pref.product_id = any(prev);

  update public.store_product_preferences pref
     set is_favorite = true, is_hidden = false, updated_at = pg_catalog.now()
   where pref.company_id = p_company and pref.customer_id = p_customer
     and pref.sort_order is not null and (not pref.is_favorite or pref.is_hidden);
end;
$function$;

revoke all on function public.save_customer_favorites_v2(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_customer_favorites_v2(uuid, uuid, jsonb) to service_role;

commit;
