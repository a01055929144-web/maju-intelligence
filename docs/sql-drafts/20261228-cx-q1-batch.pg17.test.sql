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
-- Optional slow path, disposable PG17 only: psql -X -v cx_r2=1 -f 20261228-cx-q1-batch.pg17.test.sql
-- Keep all 945 document lines and compare every output column including duplicates.
\if :{?cx_r2}
-- Repack the same 945 unique products into 45 active versions of 21 lines.
create temp table parts as
select v.company_id, v.document_id, v.published_at, md5('part-'||((i-1)/21))::uuid version_id,
       jsonb_set(v.content,'{lines}',jsonb_agg(line order by i)) content
from pricing_document_versions v,
     lateral jsonb_array_elements(v.content->'lines') with ordinality x(line,i)
where jsonb_array_length(v.content->'lines')=945
group by v.id,(i-1)/21;
update pricing_document_versions set content=jsonb_set(content,'{lines}','[]')
where jsonb_array_length(content->'lines')=945;
insert into pricing_document_versions
select version_id,company_id,document_id,content,published_at from parts;
insert into customer_pricing_document_links
select gen_random_uuid(),company_id,(select k from args),document_id,version_id,true,now() from parts;
-- Pin the same planner settings on each side; this is a controlled comparison.
analyze product_catalog;
analyze pricing_document_versions;
analyze customer_pricing_document_links;
set enable_nestloop=off;
do $bench$
declare
  n integer;
  started timestamptz;
  old_ms numeric;
  batch_ms numeric;
begin
  foreach n in array array[50,200,945] loop
    update args set ids=array(select md5(i::text)::uuid from generate_series(1,n) i);
    started := clock_timestamp();
    create temp table previous_result as select * from old_prices;
    old_ms := extract(epoch from clock_timestamp()-started)*1000;
    started := clock_timestamp();
    create temp table batch_result as select * from new_prices;
    batch_ms := extract(epoch from clock_timestamp()-started)*1000;
    if (select count(*) from batch_result where source='promise') <> n
       or (select count(*) from batch_result) <> n
       or exists ((table previous_result except all table batch_result)
                  union all (table batch_result except all table previous_result))
    then raise exception 'price parity failed at %', n; end if;
    raise notice 'items %, document lines 945, old ms %, batch ms %, parity OK', n, old_ms, batch_ms;
    drop table pg_temp.previous_result, pg_temp.batch_result;
  end loop;
end $bench$;
reset enable_nestloop;
\else
explain analyze create temp table baseline as select * from old_prices;
explain analyze select * from new_prices;
explain analyze select p.* from args,lateral received_document_products_v1(c,k,d) p;
do $$
begin
 if (select count(*) from new_prices where source='promise')<>50
 or exists ((table baseline except all table new_prices) union all (table new_prices except all table baseline))
 then raise exception 'price parity failed'; end if;
end $$;
\endif
drop view new_prices;
\ir 20261228-cx-q1-batch.down.sql
do $$ begin
 if to_regprocedure('public.self_order_prices_batch_v1(uuid,uuid,uuid[],date,boolean)') is not null
 or (select count(*) from (select * from old_prices limit 1) restored)<>1 then raise exception 'down failed'; end if;
end $$;
