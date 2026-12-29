-- Disposable PG17 only. Builds the applied CX-148c predecessor before exercising this patch.
\set ON_ERROR_STOP on
\ir 2026-11-27-CX-148c-received-price-candidates.pg17.test.sql
\ir 2026-11-27-CX-148c-received-price-candidates.sql

begin;
create temp table cx148c_badge_metadata_before as
 select oid,proowner,proacl,prosecdef,provolatile
 from pg_proc where oid='public.received_document_price_candidates_v1(uuid,uuid,date)'::regprocedure;

do $fixture$
declare version_id uuid:='50000000-0000-4000-8000-0000000000a5'; target_product text:='30000000-0000-4000-8000-000000000005';
begin
 update public.pricing_document_versions v
 set content=jsonb_set(v.content,'{lines}',(
   select jsonb_agg(case when line->>'productId'=target_product
     then line||'{"promotionId":"synthetic-promotion","badge":"임박","startsOn":"2026-11-01","endsOn":"2026-11-30","remaining":3}'::jsonb
     else line end order by ordinality)
   from jsonb_array_elements(v.content->'lines') with ordinality items(line,ordinality)
 )) where v.id=version_id;
 if not found then raise exception 'synthetic_version_missing'; end if;
end $fixture$;

do $predecessor$ declare r record; begin
 select * into r from public.received_document_price_candidates_v1(
  '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','2026-11-25')
 where product_id='30000000-0000-4000-8000-000000000005';
 if (r.badge,r.ends_on) is distinct from ('행사'::text,'2026-11-30'::date) then raise exception 'predecessor_not_reproduced: %',row_to_json(r); end if;
end $predecessor$;

create temp table cx148c_badge_rows_before as
 select jsonb_agg(to_jsonb(candidate)-'badge' order by product_id) value
 from public.received_document_price_candidates_v1(
  '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','2026-11-25') candidate;
commit;

\ir 2026-12-04-CX-148c-promotion-badge.sql

do $test$ declare r record; begin
 select * into r from public.received_document_price_candidates_v1(
  '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','2026-11-25')
 where product_id='30000000-0000-4000-8000-000000000005';
 if (r.badge,r.ends_on) is distinct from ('임박'::text,'2026-11-30'::date) then raise exception 'published_badge_not_preserved: %',row_to_json(r); end if;
 if not exists(select 1 from public.received_document_products_v1(
  '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','2026-11-25')
  where product_id='30000000-0000-4000-8000-000000000005' and badge='임박' and ends_on='2026-11-30')
 then raise exception 'wrapper_badge_drift'; end if;
 if (select jsonb_agg(to_jsonb(candidate)-'badge' order by product_id)
   from public.received_document_price_candidates_v1(
    '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','2026-11-25') candidate)
   is distinct from (select value from cx148c_badge_rows_before) then raise exception 'candidate_contract_changed'; end if;
 if exists(select 1 from cx148c_badge_metadata_before b join pg_proc p on p.oid=b.oid
   where (p.proowner,p.proacl,p.prosecdef,p.provolatile) is distinct from (b.proowner,b.proacl,b.prosecdef,b.provolatile))
 then raise exception 'function_metadata_changed'; end if;
 if has_function_privilege('anon','public.received_document_price_candidates_v1(uuid,uuid,date)','execute')
   or has_function_privilege('authenticated','public.received_document_price_candidates_v1(uuid,uuid,date)','execute')
 then raise exception 'client_execute_grant'; end if;
end $test$;

\ir 2026-12-04-CX-148c-promotion-badge.down.sql

do $down$ declare r record; begin
 select * into r from public.received_document_price_candidates_v1(
  '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','2026-11-25')
 where product_id='30000000-0000-4000-8000-000000000005';
 if (r.badge,r.ends_on) is distinct from ('행사'::text,'2026-11-30'::date) then raise exception 'down_not_restored: %',row_to_json(r); end if;
end $down$;

rollback;
select 'CX-148c promotion badge PG17 passed: actual kind preserved; expiry, candidates, grants and down unchanged' as result;
