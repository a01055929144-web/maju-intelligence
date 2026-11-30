-- CX-157b DRAFT ONLY. 운영 적용 금지: CX-157(#1494, 운영 적용 완료) 위에서, 대표 승인 문구 + audit log 같은 트랜잭션.
-- 마감 뒤에도 유통사(고객사)가 주문 관리 상세에서 직접 품목을 추가한다(store_order_settings.late_add_policy='customer_only', 기본).
--   - 멱등: CX-157 래퍼 멱등 기록(store_order_request_results, scope='customer_add')에 "최종 결과"를 저장. 같은 키 재시도 = 같은 결과, 다른 내용 = 충돌.
--   - 잠김 판정: cx157_order_lock_reason 한 함수. 마감(cutoff)만 이 경로에서 허용하고, 전표 확정·배송 요일/휴무·상태는 그대로 거부한다.
--   - 잠금 순서: 요청 키 → 매장·배송일 → 주문(래퍼·취소와 같은 방향, 교착 없음).
--   - 새로 담는 줄만 이 시점 가격. 기존 줄 단가는 보존하고 같은 품목(행사 아님)은 수량만 합산한다.
--   - 확인(received) 주문에 추가하면 submitted로 되돌리고 needs_reconfirm=true(재확인 요청). 열린 주문이 따로 있으면 open_order_exists.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $$ begin
  if to_regprocedure('public.cx157_recompute_order(uuid,uuid)') is null
    or to_regprocedure('public.cx157_order_lock_reason(uuid,uuid,text)') is null
    or to_regprocedure('public.cx157_assert_final(uuid,uuid)') is null
    or to_regprocedure('public.self_order_price(uuid,uuid,uuid,date)') is null
    or to_regclass('public.store_order_request_results') is null
    or to_regclass('public.store_order_change_events') is null
    or to_regclass('public.admin_audit_logs') is null
  then raise exception 'cx157b_dependencies_required'; end if;
  if to_regprocedure('public.customer_add_store_order_lines_v1(uuid,uuid,integer,jsonb,uuid,uuid,text)') is not null
  then raise exception 'cx157b_already_applied'; end if;
end $$;

alter table public.store_order_change_events drop constraint store_order_change_events_kind_check;
alter table public.store_order_change_events add constraint store_order_change_events_kind_check
  check (kind in ('created','merged','edited','reopened','customer_added'));

create function public.customer_add_store_order_lines_v1(
  p_company uuid, p_order uuid, p_expected_revision integer, p_lines jsonb,
  p_idempotency_key uuid, p_actor_user uuid, p_actor_name text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_order public.store_orders%rowtype; v_led public.store_order_request_results%rowtype; v_policy text; v_reason text;
  v_line jsonb; v_product public.product_catalog%rowtype; v_qty numeric; v_key text; v_seen text[] := '{}';
  v_price bigint; v_tax text; v_incl boolean; v_market boolean; v_match uuid; v_prev integer; v_count integer;
  v_added integer := 0; v_changed integer := 0; v_reopened boolean := false; v_result jsonb; v_hash text; v_name text;
begin
  if p_company is null or p_order is null or p_idempotency_key is null or p_expected_revision is null or p_expected_revision < 1
    or pg_catalog.jsonb_typeof(p_lines) is distinct from 'array' or pg_catalog.jsonb_array_length(p_lines) not between 1 and 50
  then raise exception 'order_add_invalid_request'; end if;
  v_hash := pg_catalog.md5(p_order::text || ':' || p_expected_revision::text || ':' || p_lines::text);
  v_name := nullif(pg_catalog.btrim(coalesce(p_actor_name, '')), '');

  -- 잠금 순서: 요청 키 → 매장·배송일 → 주문 (CX-157 래퍼와 같은 방향)
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_company::text || ':key:' || p_idempotency_key::text, 157));
  select * into v_led from public.store_order_request_results
    where company_id = p_company and scope = 'customer_add' and idempotency_key = p_idempotency_key;
  if found then
    if v_led.fingerprint <> v_hash then raise exception 'order_add_idempotency_conflict'; end if;
    return v_led.result;
  end if;

  select * into v_order from public.store_orders where company_id = p_company and id = p_order;
  if not found then raise exception 'order_locked_status'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    p_company::text || ':' || v_order.customer_id::text || ':' || v_order.delivery_date::text, 157));
  select * into v_order from public.store_orders where company_id = p_company and id = p_order for update;

  select coalesce((select s.late_add_policy from public.store_order_settings s where s.company_id = p_company), 'customer_only') into v_policy;
  if v_policy = 'blocked' then raise exception 'order_add_blocked'; end if;
  if v_order.status not in ('submitted','received') or v_order.delivery_date is null then raise exception 'order_locked_status'; end if;
  if v_order.revision is distinct from p_expected_revision then raise exception 'order_revision_conflict'; end if;
  if v_order.delivery_date < (pg_catalog.clock_timestamp() at time zone 'Asia/Seoul')::date then raise exception 'order_add_past_delivery'; end if;
  -- 마감(cutoff)만 허용. 전표 확정·배송 요일/휴무·상태는 같은 판정 함수 그대로 거부. 재확인 정책은 매장용이라 'reopen'으로 본다.
  v_reason := public.cx157_order_lock_reason(p_company, p_order, 'reopen');
  if v_reason is not null and v_reason <> 'cutoff' then raise exception 'order_locked_%', v_reason; end if;
  -- cx157_order_lock_reason은 첫 사유만 돌려주므로 마감이 먼저 나오면 휴무·배송 요일이 가려진다 → 마감과 무관하게 배송 가능일을 따로 확인한다.
  if not coalesce(public.cx157_delivery_day_ok(p_company, v_order.customer_id, v_order.delivery_date), false) then raise exception 'order_locked_delivery_day'; end if;
  if v_order.status = 'received' then
    -- 같은 매장·배송일에 접수 대기 주문이 따로 있으면 되돌릴 수 없다(열린 주문은 하루 한 건).
    if exists(select 1 from public.store_orders o where o.company_id = p_company and o.customer_id = v_order.customer_id
      and o.delivery_date = v_order.delivery_date and o.status = 'submitted' and o.id <> p_order)
    then raise exception 'open_order_exists'; end if;
    v_reopened := true;
  end if;
  select count(*) into v_prev from public.store_order_lines where company_id = p_company and order_id = p_order;

  for v_line in select value from pg_catalog.jsonb_array_elements(p_lines) loop
    if pg_catalog.jsonb_typeof(v_line) is distinct from 'object' or (v_line->>'productId') is null
      or (v_line->>'productId') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or pg_catalog.jsonb_typeof(v_line->'quantity') is distinct from 'number'
    then raise exception 'order_add_invalid_request'; end if;
    v_qty := (v_line->>'quantity')::numeric;
    if v_qty <= 0 or v_qty > 100000 or pg_catalog.scale(v_qty) > 3 then raise exception 'order_add_invalid_request'; end if;
    v_key := v_line->>'productId';
    if v_key = any(v_seen) then raise exception 'order_add_invalid_request'; end if;
    v_seen := pg_catalog.array_append(v_seen, v_key);
    select * into v_product from public.product_catalog where company_id = p_company and id = v_key::uuid and is_active;
    if not found then raise exception 'Product unavailable'; end if;
    select id into v_match from public.store_order_lines where company_id = p_company and order_id = p_order
      and product_id = v_product.id and promotion_id is null limit 1;
    if found then
      update public.store_order_lines set quantity = quantity + v_qty, updated_by_user_id = p_actor_user, line_updated_at = now()
        where company_id = p_company and id = v_match;
      v_changed := v_changed + 1;
    else
      v_market := coalesce(v_product.order_pricing_mode = 'market', false);
      v_price := null; v_tax := v_product.tax_type; v_incl := false;
      if not v_market then
        select p.price, p.tax_type, p.includes_tax into v_price, v_tax, v_incl
          from public.self_order_price(p_company, v_order.customer_id, v_product.id, v_order.delivery_date) p;
        if v_price is null or v_price <= 0 then raise exception 'Price unavailable'; end if;
        if v_price * v_qty > 9007199254740991 then raise exception 'Order amount too large'; end if;
      end if;
      if v_tax not in ('taxable','exempt') then raise exception 'Price unavailable'; end if;
      insert into public.store_order_lines(company_id, order_id, product_id, promotion_id, product_name, specification, sales_unit,
          quantity, unit_price, tax_type, price_includes_tax, is_market_price, added_by_user_id, added_at)
        values (p_company, p_order, v_product.id, null,
          coalesce(nullif(pg_catalog.btrim(v_product.sales_product_name), ''), nullif(pg_catalog.btrim(v_product.canonical_name), ''), v_product.purchase_product_name, ''),
          coalesce(v_product.sales_spec, ''), coalesce(v_product.sales_unit, ''), v_qty,
          case when v_market then null else v_price end, v_tax, v_incl, v_market, p_actor_user, now());
      v_added := v_added + 1;
    end if;
  end loop;
  select count(*) into v_count from public.store_order_lines where company_id = p_company and order_id = p_order;
  if v_count > 100 then raise exception 'order_add_invalid_request'; end if;

  update public.store_orders set revision = revision + 1, status = 'submitted', needs_reconfirm = needs_reconfirm or v_reopened
    where company_id = p_company and id = p_order;
  v_order := public.cx157_recompute_order(p_company, p_order);
  perform public.cx157_assert_final(p_company, p_order);
  v_result := pg_catalog.jsonb_build_object('id', v_order.id, 'revision', v_order.revision, 'status', v_order.status,
    'knownTotal', v_order.known_total, 'previousLineCount', v_prev, 'lineCount', v_count, 'added', v_added, 'changed', v_changed,
    'reopened', v_reopened);
  insert into public.store_order_change_events(company_id, order_id, kind, actor_user_id, revision, detail)
    values (p_company, p_order, 'customer_added', p_actor_user, v_order.revision,
      pg_catalog.jsonb_build_object('previousLineCount', v_prev, 'lineCount', v_count, 'added', v_added, 'changed', v_changed,
        'reopened', v_reopened, 'actorName', v_name));
  insert into public.store_order_request_results(company_id, scope, idempotency_key, fingerprint, order_id, result)
    values (p_company, 'customer_add', p_idempotency_key, v_hash, p_order, v_result);
  insert into public.admin_audit_logs(actor_user_id, company_id, action, target_type, target_id, metadata)
    values (p_actor_user, p_company, 'customer_store_order_lines_added', 'store_order', p_order,
      pg_catalog.jsonb_build_object('actorName', v_name, 'requestKey', p_idempotency_key, 'result', v_result));
  return v_result;
end $$;

revoke all on function public.customer_add_store_order_lines_v1(uuid, uuid, integer, jsonb, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.customer_add_store_order_lines_v1(uuid, uuid, integer, jsonb, uuid, uuid, text) to service_role;
notify pgrst, 'reload schema';
commit;
