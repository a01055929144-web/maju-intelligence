-- DRAFT ONLY. CX-Q1. One company/customer/date per request, unique products.
begin;
create function public.self_order_prices_batch_v1(p_company uuid, p_customer uuid, p_products uuid[], p_date date, p_include_promise boolean default true)
returns table(product_id uuid, price bigint, tax_type text, includes_tax boolean, market boolean, source text, promise_until date)
language sql stable security invoker set search_path = '' as $cx148c$
 -- cx148c: received store document -> default sheet -> margin catalog -> base.
 with candidates as materialized (
   select * from public.received_document_price_candidates_v1(p_company,p_customer,p_date)
   where p_include_promise
 )
 select product.id, case when product.order_pricing_mode = 'market' then null else coalesce(document.price,catalog.price,nullif(base.price,0)) end,
   coalesce(document.tax_type,product.tax_type),coalesce(document.includes_tax,false),product.order_pricing_mode = 'market',
   case when product.order_pricing_mode = 'market' then 'market' when document.price is not null then 'promise'
     when catalog.price is not null then 'catalog' when base.price > 0 then 'base' else 'unavailable' end,
   case when document.price is not null then document.promise_until end
 from public.product_catalog product
 left join candidates document on document.product_id = product.id
 left join lateral (select nullif(public.margin_template_price_v1(p_company,p_customer,product.id),0) as price) catalog on true
 left join public.pricing_p0_effective base on base.company_id = product.company_id and base.product_id = product.id
 where product.company_id = p_company and product.id = any(p_products) and product.is_active
$cx148c$;
revoke all on function public.self_order_prices_batch_v1(uuid,uuid,uuid[],date,boolean) from public,anon,authenticated;
grant execute on function public.self_order_prices_batch_v1(uuid,uuid,uuid[],date,boolean) to service_role;
notify pgrst,'reload schema';
commit;
