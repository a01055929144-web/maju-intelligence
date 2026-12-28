begin;
drop function public.self_order_prices_batch_v1(uuid,uuid,uuid[],date,boolean);
notify pgrst,'reload schema';
commit;
