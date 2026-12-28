-- Disposable PG17 database only. Run with psql -X -f.
\set ON_ERROR_STOP on
\ir 2026-11-27-CX-148c-received-price-candidates.pg17.test.sql
\ir 2026-11-27-CX-148c-received-price-candidates.sql
\ir 20261228-cx-q1-batch.sql
reset role;
insert into product_catalog(id,company_id,sales_unit,tax_type)
select md5(i::text)::uuid,'10000000-0000-4000-8000-000000000001','EA','taxable'
from generate_series(1,945) i;
update pricing_document_versions set content=jsonb_set(content || '{"validUntil":"2026-11-30","showPrice":true}','{lines}',(
 select jsonb_agg(jsonb_build_object('productId',md5(i::text)::uuid,'unit','EA','visible',true,'price',5000+i))
 from generate_series(1,945) i))
where id='50000000-0000-4000-8000-0000000000a5';
create temp table args as select '10000000-0000-4000-8000-000000000001'::uuid c,
 '20000000-0000-4000-8000-000000000001'::uuid k,date '2026-11-25' d,
 array(select md5(i::text)::uuid from generate_series(1,50) i) ids;
set jit=off;
create temp view old_prices as select id product_id,p.* from args,
 unnest(ids) id, lateral self_order_price_v2(c,k,id,d,true) p;
create temp view new_prices as select p.* from args,lateral self_order_prices_batch_v1(c,k,ids,d,true) p;
explain analyze create temp table baseline as select * from old_prices;
explain analyze select * from new_prices;
explain analyze select p.* from args,lateral received_document_products_v1(c,k,d) p;
do $$
begin
 if (select count(*) from new_prices where source='promise')<>50
 or exists ((table baseline except all table new_prices) union all (table new_prices except all table baseline))
 then raise exception 'price parity failed'; end if;
end $$;
drop view new_prices;
\ir 20261228-cx-q1-batch.down.sql
do $$ begin
 if to_regprocedure('public.self_order_prices_batch_v1(uuid,uuid,uuid[],date,boolean)') is not null
 or (select count(*) from (select * from old_prices limit 1) restored)<>1 then raise exception 'down failed'; end if;
end $$;
