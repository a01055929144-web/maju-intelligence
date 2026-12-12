-- Remove the v2 shared-cart functions; the cart table and v1 functions stay.
begin;
set local lock_timeout='3s'; set local statement_timeout='30s';
drop function public.clear_store_order_cart_v1(uuid,uuid,uuid,jsonb);
drop function public.save_store_order_cart_line_v2(uuid,uuid,uuid,uuid,uuid,numeric,timestamptz);
drop function public.store_order_cart_lines_v2(uuid,uuid,uuid);
commit;
