\set ON_ERROR_STOP on
-- CX-157b 시험 본문. 앞부분(합성 스키마 + CX-157 PR1 SQL 적용)은 워크플로가 만든다:
--   sed -n '1,/^\ir 2026-11-29-CX-157-one-order-per-store-day.sql/p' <PR1 시험> | sed '$d'  → 합성 스키마
--   그다음 PR1 SQL, 그다음 이 파일.
alter table public.store_order_lines add column product_name text, add column specification text, add column sales_unit text;
create table public.admin_audit_logs(id uuid primary key default gen_random_uuid(), actor_user_id uuid, company_id uuid, action text not null,
  target_type text, target_id uuid, metadata jsonb not null default '{}', created_at timestamptz not null default now());
create table public.product_catalog(company_id uuid, id uuid, is_active boolean, order_pricing_mode text, tax_type text,
  sales_product_name text, canonical_name text, purchase_product_name text, sales_spec text, sales_unit text);
create function public.self_order_price(p_company uuid, p_customer uuid, p_product uuid, p_date date)
returns table(price bigint, tax_type text, includes_tax boolean, market boolean) language sql as $f$ select 1500::bigint, 'taxable'::text, false, false $f$;
insert into public.product_catalog values
 ('00000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001',true,'fixed','taxable','양파','양파','양파','1kg','봉'),
 ('00000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002',true,'fixed','taxable','대파','대파','대파','1단','단'),
 ('00000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000009',false,'fixed','taxable','단종','단종','단종','','개');

\ir 2026-11-29-CX-157b-customer-add-lines.sql

grant all on all tables in schema public to service_role;
do $$
declare
  c constant uuid := '00000000-0000-4000-8000-000000000001'; cust constant uuid := '10000000-0000-4000-8000-000000000001';
  u constant uuid := '90000000-0000-4000-8000-000000000001';
  p1 constant uuid := '40000000-0000-4000-8000-000000000001'; p2 constant uuid := '40000000-0000-4000-8000-000000000002';
  o uuid; r jsonb; r2 jsonb; k uuid := gen_random_uuid(); lines jsonb;
begin
  insert into public.store_orders(company_id, customer_id, delivery_date) values (c, cust, current_date + 4) returning id into o;
  insert into public.store_order_lines(company_id, order_id, product_id, quantity, unit_price, tax_type, product_name)
    values (c, o, p1, 2, 1000, 'taxable', '양파');
  perform public.cx157_recompute_order(c, o);
  lines := jsonb_build_array(jsonb_build_object('productId', p1, 'quantity', 1), jsonb_build_object('productId', p2, 'quantity', 3));

  -- 1) 추가: 기존 줄 단가 유지·수량 합산, 새 줄은 지금 가격, 금액 재계산, 이력·감사 기록
  r := public.customer_add_store_order_lines_v1(c, o, 1, lines, k, u, '합성 담당');
  assert (r->>'revision')::int = 2 and (r->>'previousLineCount')::int = 1 and (r->>'lineCount')::int = 2 and not (r->>'reopened')::boolean;
  assert (select quantity from public.store_order_lines where order_id = o and product_id = p1) = 3;
  assert (select unit_price from public.store_order_lines where order_id = o and product_id = p1) = 1000, 'existing price kept';
  assert (select unit_price from public.store_order_lines where order_id = o and product_id = p2) = 1500, 'new line priced now';
  assert (select added_by_user_id from public.store_order_lines where order_id = o and product_id = p2) = u;
  assert (select known_total from public.store_orders where id = o) = (select sum(supply_amount + tax_amount) from public.store_order_lines where order_id = o);
  assert (select count(*) from public.store_order_change_events where order_id = o and kind = 'customer_added') = 1;
  assert (select count(*) from public.admin_audit_logs where action = 'customer_store_order_lines_added') = 1;
  -- 2) 같은 키 재시도는 같은 결과(더 안 더해짐), 다른 내용은 충돌
  r2 := public.customer_add_store_order_lines_v1(c, o, 1, lines, k, u, '합성 담당');
  assert r2 = r and (select quantity from public.store_order_lines where order_id = o and product_id = p1) = 3;
  begin perform public.customer_add_store_order_lines_v1(c, o, 1, jsonb_build_array(jsonb_build_object('productId', p1, 'quantity', 9)), k, u, 'x');
    raise exception 'conflict_missed'; exception when raise_exception then assert sqlerrm = 'order_add_idempotency_conflict'; end;
  -- 3) 낡은 revision / 없는 주문 / 지난 배송일 / 취소 주문
  begin perform public.customer_add_store_order_lines_v1(c, o, 1, lines, gen_random_uuid(), u, 'x');
    raise exception 'stale_missed'; exception when raise_exception then assert sqlerrm = 'order_add_state_conflict'; end;
  update public.store_orders set delivery_date = current_date - 1 where id = o;
  begin perform public.customer_add_store_order_lines_v1(c, o, 2, lines, gen_random_uuid(), u, 'x');
    raise exception 'past_missed'; exception when raise_exception then assert sqlerrm = 'order_add_state_conflict'; end;
  update public.store_orders set delivery_date = current_date + 4, status = 'cancelled' where id = o;
  begin perform public.customer_add_store_order_lines_v1(c, o, 2, lines, gen_random_uuid(), u, 'x');
    raise exception 'cancelled_missed'; exception when raise_exception then assert sqlerrm = 'order_add_state_conflict'; end;
  -- 4) 확인된(received) 주문: 작성중 전표면 submitted 로 되돌려 재확인, 확정 전표면 거부
  update public.store_orders set status = 'received' where id = o;
  insert into public.business_documents(company_id, source_type, source_key, status) values (c, 'order', 'order:' || o, 'draft');
  r := public.customer_add_store_order_lines_v1(c, o, 2, jsonb_build_array(jsonb_build_object('productId', p2, 'quantity', 1)), gen_random_uuid(), u, 'x');
  assert (r->>'reopened')::boolean and r->>'status' = 'submitted' and (select quantity from public.store_order_lines where order_id = o and product_id = p2) = 4;
  update public.store_orders set status = 'received' where id = o;
  update public.business_documents set status = 'confirmed';
  begin perform public.customer_add_store_order_lines_v1(c, o, 3, lines, gen_random_uuid(), u, 'x');
    raise exception 'confirmed_doc_missed'; exception when raise_exception then assert sqlerrm = 'order_locked_document_confirmed'; end;
  update public.store_orders set status = 'submitted' where id = o;
  -- 5) 입력 검증
  begin perform public.customer_add_store_order_lines_v1(c, o, 3, jsonb_build_array(jsonb_build_object('productId', p1, 'quantity', 0)), gen_random_uuid(), u, 'x');
    raise exception 'zero_missed'; exception when raise_exception then assert sqlerrm = 'order_add_invalid_request'; end;
  begin perform public.customer_add_store_order_lines_v1(c, o, 3, jsonb_build_array(jsonb_build_object('productId', '40000000-0000-4000-8000-000000000009', 'quantity', 1)), gen_random_uuid(), u, 'x');
    raise exception 'inactive_missed'; exception when raise_exception then assert sqlerrm = 'Product unavailable'; end;
  -- 6) 설정 blocked 면 고객사 직접 추가도 거부
  update public.store_order_settings set late_add_policy = 'blocked';
  begin perform public.customer_add_store_order_lines_v1(c, o, 3, lines, gen_random_uuid(), u, 'x');
    raise exception 'blocked_missed'; exception when raise_exception then assert sqlerrm = 'order_add_blocked'; end;
  update public.store_order_settings set late_add_policy = 'customer_only';
end $$;
do $$ begin
  assert has_function_privilege('service_role', 'public.customer_add_store_order_lines_v1(uuid,uuid,integer,jsonb,uuid,uuid,text)', 'execute');
  assert not has_function_privilege('anon', 'public.customer_add_store_order_lines_v1(uuid,uuid,integer,jsonb,uuid,uuid,text)', 'execute');
  assert not has_function_privilege('authenticated', 'public.customer_add_store_order_lines_v1(uuid,uuid,integer,jsonb,uuid,uuid,text)', 'execute');
end $$;

\ir 2026-11-29-CX-157b-customer-add-lines.down.sql
do $$ begin
  assert to_regprocedure('public.customer_add_store_order_lines_v1(uuid,uuid,integer,jsonb,uuid,uuid,text)') is null;
  assert (select count(*) from public.store_order_change_events where kind = 'customer_added') = 0;
end $$;
select 'CX-157b customer add lines PG17 checks passed' as result;
