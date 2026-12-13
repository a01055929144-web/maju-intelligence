-- Turn CUSTOMER_FIXED_ITEMS off and stop any reader of default_quantity first.
-- Refuses to drop saved quantities.
begin;
lock table public.store_product_preferences in access exclusive mode;
do $$ begin
  if exists (select 1 from public.store_product_preferences where default_quantity is not null) then
    raise exception 'customer_fixed_items_down_has_data';
  end if;
end $$;
drop function if exists public.save_customer_fixed_items_v1(uuid, uuid, jsonb);
alter table public.store_product_preferences drop column if exists default_quantity;
commit;
