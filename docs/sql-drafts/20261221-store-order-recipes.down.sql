-- Down for 20261221-store-order-recipes.sql. 점주가 만든 레시피가 있으면 멈춘다(지우려면 대표 승인 후 수동).
begin;
set local lock_timeout = '5s';
do $$ begin
  if to_regclass('public.store_order_recipes') is not null and exists (select 1 from public.store_order_recipes) then
    raise exception 'store_order_recipes_down_has_data';
  end if;
end $$;
drop function if exists public.save_store_order_recipes_v1(uuid, uuid, jsonb);
drop table if exists public.store_order_recipe_items;
drop table if exists public.store_order_recipes;
commit;
