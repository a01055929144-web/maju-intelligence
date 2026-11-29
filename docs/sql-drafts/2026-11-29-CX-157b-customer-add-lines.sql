-- CX-157b DRAFT ONLY. 운영 적용 금지: CX-157 PR1 SQL이 먼저 적용돼 있어야 하고, 대표 승인 문구 + audit log 같은 트랜잭션.
-- 마감 뒤에도 고객사가 주문 관리에서 직접 품목을 추가한다(late_add_policy='customer_only' 기본안).
-- 새로 담는 줄만 이 시점 가격으로 계산하고 기존 줄 단가·수량은 건드리지 않는다. 같은 품목(행사 아님)은 수량 합산.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $$ begin
  if to_regprocedure('public.cx157_recompute_order(uuid,uuid)') is null
    or to_regprocedure('public.self_order_price(uuid,uuid,uuid,date)') is null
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
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order public.store_orders%rowtype; v_audit public.admin_audit_logs%rowtype; v_policy text;
  v_line jsonb; v_product public.product_catalog%rowtype; v_qty numeric; v_key text; v_seen text[] := '{}';
  v_price bigint; v_tax text; v_incl boolean; v_market boolean; v_match uuid; v_prev integer; v_count integer;
  v_added integer := 0; v_changed integer := 0; v_reopened boolean := false; v_result jsonb; v_hash text;
begin
  if p_company is null or p_order is null or p_idempotency_key is null or p_expected_revision is null or p_expected_revision < 1
    or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 50
  then raise exception 'order_add_invalid_request'; end if;
  v_hash := md5(p_order::text || ':' || p_expected_revision || ':' || p_lines::text);

  perform pg_advisory_xact_lock(hashtextextended(p_company::text || ':' || p_idempotency_key::text, 0));
  select * into v_audit from public.admin_audit_logs where company_id = p_company
    and action = 'customer_store_order_lines_added' and metadata->>'requestKey' = p_idempotency_key::text
    order by created_at desc limit 1;
  if found then
    if v_audit.metadata->>'fingerprint' is distinct from v_hash then raise exception 'order_add_idempotency_conflict'; end if;
    return v_audit.metadata->'result';
  end if;

  select coalesce((select s.late_add_policy from public.store_order_settings s where s.company_id = p_company), 'customer_only') into v_policy;
  if v_policy = 'blocked' then raise exception 'order_add_blocked'; end if;

  select * into v_order from public.store_orders where company_id = p_company and id = p_order for update;
  if not found or v_order.status not in ('submitted','received') or v_order.revision is distinct from p_expected_revision
  then raise exception 'order_add_state_conflict'; end if;
  if v_order.delivery_date is null or v_order.delivery_date < (clock_timestamp() at time zone 'Asia/Seoul')::date
  then raise exception 'order_add_state_conflict'; end if;
  if v_order.status = 'received' then
    -- 확정된 전표가 있으면 전표 수정 경로(revise)로만 바꾼다. 작성중이면 다시 [확인]할 때 전표 줄이 갱신된다.
    if exists(select 1 from public.business_documents d where d.company_id = p_company and d.source_type = 'order'
      and d.source_key = 'order:' || v_order.id and d.status <> 'draft') then raise exception 'order_locked_document_confirmed'; end if;
    v_reopened := true;
  end if;
  select count(*) into v_prev from public.store_order_lines where company_id = p_company and order_id = p_order;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    if jsonb_typeof(v_line) is distinct from 'object' then raise exception 'order_add_invalid_request'; end if;
    v_qty := (v_line->>'quantity')::numeric;
    if v_qty is null or v_qty <= 0 or v_qty > 100000 or scale(v_qty) > 3 or v_qty::text in ('NaN','Infinity','-Infinity')
      or (v_line->>'productId') is null then raise exception 'order_add_invalid_request'; end if;
    v_key := v_line->>'productId';
    if v_key = any(v_seen) then raise exception 'order_add_invalid_request'; end if;
    v_seen := array_append(v_seen, v_key);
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
      if v_tax not in ('taxable','exempt') then raise exception 'Tax type unavailable'; end if;
      insert into public.store_order_lines(company_id, order_id, product_id, promotion_id, product_name, specification, sales_unit,
          quantity, unit_price, tax_type, price_includes_tax, is_market_price, added_by_user_id, added_at)
        values (p_company, p_order, v_product.id, null,
          coalesce(nullif(btrim(v_product.sales_product_name), ''), nullif(btrim(v_product.canonical_name), ''), v_product.purchase_product_name, ''),
          coalesce(v_product.sales_spec, ''), coalesce(v_product.sales_unit, ''), v_qty,
          case when v_market then null else v_price end, v_tax, v_incl, v_market, p_actor_user, now());
      v_added := v_added + 1;
    end if;
  end loop;
  select count(*) into v_count from public.store_order_lines where company_id = p_company and order_id = p_order;
  if v_count > 100 then raise exception 'order_add_invalid_request'; end if;

  update public.store_orders set revision = revision + 1, status = 'submitted' where company_id = p_company and id = p_order;
  v_order := public.cx157_recompute_order(p_company, p_order);
  v_result := jsonb_build_object('id', v_order.id, 'revision', v_order.revision, 'status', v_order.status,
    'knownTotal', v_order.known_total, 'previousLineCount', v_prev, 'lineCount', v_count, 'reopened', v_reopened);
  insert into public.store_order_change_events(company_id, order_id, kind, actor_user_id, revision, detail)
    values (p_company, p_order, 'customer_added', p_actor_user, v_order.revision,
      jsonb_build_object('previousLineCount', v_prev, 'lineCount', v_count, 'added', v_added, 'changed', v_changed,
        'actorName', nullif(btrim(coalesce(p_actor_name, '')), '')));
  insert into public.admin_audit_logs(actor_user_id, company_id, action, target_type, target_id, metadata)
    values (p_actor_user, p_company, 'customer_store_order_lines_added', 'store_order', p_order,
      jsonb_build_object('actorName', nullif(btrim(coalesce(p_actor_name, '')), ''), 'requestKey', p_idempotency_key,
        'fingerprint', v_hash, 'result', v_result));
  return v_result;
end $$;

revoke all on function public.customer_add_store_order_lines_v1(uuid, uuid, integer, jsonb, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.customer_add_store_order_lines_v1(uuid, uuid, integer, jsonb, uuid, uuid, text) to service_role;
notify pgrst, 'reload schema';
commit;
