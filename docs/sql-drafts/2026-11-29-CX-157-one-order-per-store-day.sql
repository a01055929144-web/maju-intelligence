-- CX-157 PR1 DRAFT ONLY. 운영 적용 금지: 대표 승인 문구 + audit log(db_migration_applied)를 같은 트랜잭션에 기록할 때만.
-- 1매장·1배송일 = 1주문 = 1전표. 열린 주문(submitted)은 매장·배송일당 최대 1개, 새 주문은 열린 주문에 합쳐진다.
--
-- [적용 전 점검 쿼리 — 아래 DO 블록과 같은 조건. 0행이어야 인덱스가 만들어진다]
--   select company_id, customer_id, delivery_date, count(*), array_agg(id order by submitted_at)
--     from public.store_orders
--    where status = 'submitted' and delivery_date >= date '2026-11-30'
--    group by 1,2,3 having count(*) > 1;
-- 지난 배송일 중복은 그대로 둔다(인덱스 범위 밖). 미래 배송일 중복은 대표 승인 후 합친 뒤 적용한다.
--
-- [대표 확인 2건 — 기본안, 설정으로 변경]
--   store_order_settings.reconfirm_policy : 'reopen'(기본) 확인 후·마감 전 추가 → 같은 주문이 다시 submitted + 재확인 배지
--                                           'block'        확인 후에는 매장 수정 거부
--   store_order_settings.late_add_policy  : 'customer_only'(기본) 마감 뒤 매장 추가 거부, 고객사가 직접 추가(PR3)
--                                           'blocked'        마감 뒤 고객사 직접 추가도 막음
begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';

do $$ begin
  if to_regprocedure('public.place_store_order_core_v2(text,jsonb)') is null
    or to_regprocedure('public.self_order_member(uuid,uuid,uuid)') is null
    or to_regclass('public.store_account_order_requests') is null
    or to_regclass('public.store_order_requests') is null or to_regclass('public.storefront_links') is null
    or to_regclass('public.business_documents') is null
  then raise exception 'cx157_dependencies_required'; end if;
  if to_regprocedure('public.cx157_place_store_order_core_v2_inner(text,jsonb)') is not null
  then raise exception 'cx157_already_applied'; end if;
  if exists(select 1 from public.store_orders where status = 'submitted' and delivery_date >= date '2026-11-30'
    group by company_id, customer_id, delivery_date having count(*) > 1)
  then raise exception 'cx157_duplicate_open_orders_exist'; end if;
end $$;

alter table public.store_order_settings
  add column reconfirm_policy text not null default 'reopen' check (reconfirm_policy in ('reopen','block')),
  add column late_add_policy text not null default 'customer_only' check (late_add_policy in ('customer_only','blocked'));

-- open_slot: 합치는 동안(같은 트랜잭션 안에서만) 기존 열린 주문이 인덱스에서 잠시 빠지도록 하는 칸. 평소 항상 true.
alter table public.store_orders
  add column needs_reconfirm boolean not null default false,
  add column open_slot boolean not null default true;
create unique index store_orders_one_open_per_store_day_uq
  on public.store_orders(company_id, customer_id, delivery_date)
  where status = 'submitted' and open_slot and delivery_date >= date '2026-11-30';

-- 줄 작성자·수정자. 이름은 화면에서 멤버 id로 찾는다(이름 바뀜 대응).
alter table public.store_order_lines
  add column added_by_member_id uuid, add column added_by_user_id uuid, add column added_at timestamptz not null default now(),
  add column updated_by_member_id uuid, add column updated_by_user_id uuid, add column line_updated_at timestamptz;

create table public.store_order_change_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  order_id uuid not null,
  kind text not null check (kind in ('created','merged','edited','reopened')),
  actor_member_id uuid,
  actor_user_id uuid,
  revision integer,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now(),
  foreign key (company_id, order_id) references public.store_orders(company_id, id) on delete cascade
);
create index store_order_change_events_order_idx on public.store_order_change_events(company_id, order_id, created_at);
alter table public.store_order_change_events enable row level security;
revoke all on public.store_order_change_events from public, anon, authenticated;
grant select, insert on public.store_order_change_events to service_role;

-- 고객사가 다시 [확인]하면 재확인 배지를 끈다.
create function public.store_orders_clear_reconfirm() returns trigger language plpgsql
set search_path = public, pg_temp as $$ begin new.needs_reconfirm := false; return new; end $$;
create trigger store_orders_clear_reconfirm before update of status on public.store_orders
  for each row when (new.status = 'received' and old.status is distinct from new.status)
  execute function public.store_orders_clear_reconfirm();

-- 마감·최소금액 규칙(고객 > 권역 > 회사 순). 주문 엔진과 같은 우선순위.
create function public.cx157_order_rules(p_company uuid, p_customer uuid)
returns table(cutoff_days integer, cutoff_time time, minimum_amount bigint, minimum_policy text, delivery_fee bigint)
language sql stable security invoker set search_path = public, pg_temp as $$
  select coalesce(cr.cutoff_days_before, tr.cutoff_days_before, s.cutoff_days_before, 1)::integer,
         coalesce(cr.cutoff_time, tr.cutoff_time, s.cutoff_time, time '22:00'),
         coalesce(cr.minimum_amount, tr.minimum_amount, s.minimum_amount, 0)::bigint,
         coalesce(cr.minimum_policy, tr.minimum_policy, s.minimum_policy, 'notice'),
         coalesce(cr.delivery_fee, tr.delivery_fee, s.delivery_fee, 0)::bigint
  from (select 1) x
  left join public.store_order_settings s on s.company_id = p_company
  left join public.normalized_customers n on n.company_id = p_company and n.id = p_customer
  left join public.store_order_territory_rules tr on tr.company_id = p_company and tr.territory_id = n.delivery_territory_id
  left join public.store_order_customer_rules cr on cr.company_id = p_company and cr.customer_id = p_customer
$$;

create function public.cx157_cutoff_passed(p_company uuid, p_customer uuid, p_date date) returns boolean
language sql stable security invoker set search_path = public, pg_temp as $$
  select (clock_timestamp() at time zone 'Asia/Seoul') >= (p_date - r.cutoff_days)::timestamp + r.cutoff_time
  from public.cx157_order_rules(p_company, p_customer) r
$$;

-- 줄 합계로 주문 금액을 다시 계산(수량·단가는 건드리지 않는다). 배송비는 엔진과 같은 규칙.
create function public.cx157_recompute_order(p_company uuid, p_order uuid) returns public.store_orders
language plpgsql security invoker set search_path = public, pg_temp as $$
declare o public.store_orders%rowtype; r record; t bigint; x bigint; v bigint; m boolean; fee bigint;
begin
  select * into o from public.store_orders where company_id = p_company and id = p_order;
  select coalesce(sum(supply_amount) filter (where tax_type = 'taxable'), 0),
         coalesce(sum(supply_amount) filter (where tax_type = 'exempt'), 0),
         coalesce(sum(tax_amount), 0), coalesce(bool_or(is_market_price), false)
    into t, x, v, m from public.store_order_lines where company_id = p_company and order_id = p_order;
  select * into r from public.cx157_order_rules(o.company_id, o.customer_id);
  fee := case when r.minimum_policy = 'fee' and t + x + v < r.minimum_amount then r.delivery_fee else 0 end;
  update public.store_orders set taxable_supply = t, exempt_supply = x, tax_amount = v, delivery_fee = fee,
      known_total = t + x + v + fee, has_market_price = m, updated_at = now()
    where company_id = p_company and id = p_order returning * into o;
  return o;
end $$;

-- 화면용: 이 매장·배송일의 열린 주문과 잠김 상태. 잠김 판정은 서버 함수와 같은 규칙.
create function public.store_open_order_state_v1(p_company uuid, p_account uuid, p_user uuid, p_date date)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare a public.store_accounts%rowtype; o public.store_orders%rowtype; s public.store_order_settings%rowtype;
  reason text; n integer;
begin
  if public.self_order_member(p_company, p_account, p_user) is null then raise exception 'Store member unavailable'; end if;
  select * into a from public.store_accounts where company_id = p_company and id = p_account;
  select * into o from public.store_orders where company_id = p_company and customer_id = a.customer_id
    and delivery_date = p_date and status in ('submitted','received')
    order by (status = 'submitted') desc, submitted_at desc limit 1;
  select * into s from public.store_order_settings where company_id = p_company;
  if o.id is null then return null; end if;
  reason := case when public.cx157_cutoff_passed(p_company, a.customer_id, p_date) then 'cutoff'
    when o.status = 'received' and coalesce(s.reconfirm_policy, 'reopen') = 'block' then 'confirmed' else null end;
  select count(*) into n from public.store_order_lines where company_id = p_company and order_id = o.id;
  return jsonb_build_object('orderId', o.id, 'status', o.status, 'revision', o.revision, 'deliveryDate', o.delivery_date,
    'lineCount', n, 'needsReconfirm', o.needs_reconfirm, 'orderedByMemberId', o.ordered_by_member_id,
    'locked', reason is not null, 'lockReason', reason,
    'lateAddPolicy', coalesce(s.late_add_policy, 'customer_only'));
end $$;

-- 기존 핵심 함수는 이름만 바꿔 안쪽 함수로 둔다(CX-75/117 본문 그대로, 권한은 새 껍데기만 호출).
alter function public.place_store_order_core_v2(text, jsonb) rename to cx157_place_store_order_core_v2_inner;
revoke all on function public.cx157_place_store_order_core_v2_inner(text, jsonb) from public, anon, authenticated, service_role;

-- 안쪽 함수 호출 구간 표시: 카탈로그 입구는 안쪽에서 공개 입구를 다시 부르므로 두 번 합치지 않게 한다.
create function public.cx157_call_inner(p_entry text, p_request jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare v_result jsonb;
begin
  perform pg_catalog.set_config('cx157.active', '1', true);
  v_result := public.cx157_place_store_order_core_v2_inner(p_entry, p_request);
  perform pg_catalog.set_config('cx157.active', '0', true);
  return v_result;
end $$;

create function public.place_store_order_core_v2(p_entry text, p_request jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid; v_account uuid; v_user uuid; v_customer uuid; v_member uuid; v_date date; v_key uuid; v_link uuid;
  v_order_id uuid; v_expected integer; v_token boolean;
  v_open public.store_orders%rowtype; v_new public.store_orders%rowtype; v_line public.store_order_lines%rowtype;
  v_policy text; v_reopened boolean := false; v_result jsonb; v_final jsonb; v_old jsonb;
  v_prev_count integer; v_count integer; v_added integer; v_changed integer; v_removed integer; v_match uuid; v_memo text;
  v_replay boolean;
begin
  -- 안쪽 호출 중 다시 들어온 요청, 일괄 입구, 모르는 입구는 그대로 안쪽 함수로.
  if coalesce(pg_catalog.current_setting('cx157.active', true), '0') = '1' or jsonb_typeof(p_request) is distinct from 'object'
    or p_entry = 'place_store_account_orders'
  then return public.cx157_place_store_order_core_v2_inner(p_entry, p_request); end if;
  v_token := p_entry in ('place_store_order','place_store_member_order','place_store_catalog_order_v1','place_store_catalog_member_order_v1');
  if p_entry <> 'place_store_account_order' and not v_token then
    -- 배송지 스냅샷 입구 등: 합치기는 아직 없다. 열린 주문이 있으면 새로 만들지 않고 이어 담도록 거부.
    if p_request->>'p_order_id' is null and p_request->>'p_delivery_date' is not null and p_request->>'p_token_hash' is not null then
      select l.company_id, l.customer_id into v_company, v_customer
        from public.storefront_links l where l.token_hash = p_request->>'p_token_hash';
      if v_customer is not null and exists(select 1 from public.store_orders o where o.company_id = v_company
        and o.customer_id = v_customer and o.delivery_date = (p_request->>'p_delivery_date')::date
        and o.status in ('submitted','received'))
      then raise exception 'open_order_exists'; end if;
    end if;
    return public.cx157_call_inner(p_entry, p_request);
  end if;

  v_account := (p_request->>'p_store_account_id')::uuid; v_user := (p_request->>'p_auth_user_id')::uuid;
  v_date := (p_request->>'p_delivery_date')::date; v_key := (p_request->>'p_idempotency_key')::uuid;
  v_order_id := (p_request->>'p_order_id')::uuid; v_expected := (p_request->>'p_expected_revision')::integer;
  if v_token then
    select l.company_id, l.customer_id, l.id into v_company, v_customer, v_link
      from public.storefront_links l where l.token_hash = p_request->>'p_token_hash';
    v_member := (p_request->>'p_member_id')::uuid; -- 링크만으로 주문하면 null(작성자 미기록)
  else
    v_company := (p_request->>'p_company')::uuid;
    select a.customer_id into v_customer from public.store_accounts a where a.company_id = v_company and a.id = v_account;
    v_member := public.self_order_member(v_company, v_account, v_user);
  end if;
  -- 대상·구성원이 확인되지 않으면 기존 엔진이 같은 오류를 낸다.
  if v_customer is null or (not v_token and v_member is null) or v_date is null or v_key is null
    or jsonb_typeof(p_request->'p_lines') is distinct from 'array'
  then return public.cx157_call_inner(p_entry, p_request); end if;

  -- 같은 매장·배송일 주문을 한 줄로 세운다. 동시 주문은 여기서 순서대로 처리된다.
  perform pg_advisory_xact_lock(hashtextextended(v_company::text || ':' || v_customer::text || ':' || v_date::text, 157));
  -- 재시도: 처음 요청이 저장돼 있으면 엔진이 저장된 결과를 그대로 돌려준다(합쳐진 주문도 동일).
  if v_token then
    select exists(select 1 from public.store_order_requests r where r.company_id = v_company and r.link_id = v_link
      and r.idempotency_key = v_key) into v_replay;
  else
    select exists(select 1 from public.store_account_order_requests r where r.company_id = v_company
      and r.idempotency_key = v_key) into v_replay;
  end if;
  if v_replay then return public.cx157_call_inner(p_entry, p_request); end if;
  select coalesce((select s.reconfirm_policy from public.store_order_settings s where s.company_id = v_company), 'reopen') into v_policy;

  if v_order_id is not null then
    ---------------------------------------------------------------- 수정(전체 줄 교체) 경로
    select * into v_open from public.store_orders where company_id = v_company and id = v_order_id
      and customer_id = v_customer for update;
    if not found then return public.cx157_call_inner(p_entry, p_request); end if;
    if v_open.revision is distinct from v_expected then raise exception 'order_revision_conflict'; end if;
    if v_date is distinct from v_open.delivery_date and exists(select 1 from public.store_orders o
      where o.company_id = v_company and o.customer_id = v_customer and o.delivery_date = v_date
        and o.id <> v_open.id and o.status in ('submitted','received')) then raise exception 'open_order_exists'; end if;
    if v_open.status not in ('submitted','received') then raise exception 'order_locked_status'; end if;
    if public.cx157_cutoff_passed(v_company, v_customer, v_open.delivery_date) then raise exception 'order_locked_cutoff'; end if;
    if v_open.status = 'received' then
      if v_policy = 'block' then raise exception 'order_locked_confirmed'; end if;
      if exists(select 1 from public.business_documents d where d.company_id = v_company and d.source_type = 'order'
        and d.source_key = 'order:' || v_open.id and d.status <> 'draft') then raise exception 'order_locked_document_confirmed'; end if;
      update public.store_orders set status = 'submitted', needs_reconfirm = true where company_id = v_company and id = v_open.id;
      v_reopened := true;
    end if;
    select coalesce(jsonb_agg(to_jsonb(l)), '[]') into v_old from public.store_order_lines l
      where l.company_id = v_company and l.order_id = v_open.id;
    v_result := public.cx157_call_inner(p_entry, p_request);
    -- 이미 있던 줄은 단가·작성자를 되돌린다(새로 담는 줄만 이 시점 가격).
    update public.store_order_lines n set unit_price = o.unit_price, tax_type = o.tax_type,
        price_includes_tax = o.price_includes_tax, is_market_price = o.is_market_price,
        added_by_member_id = o.added_by_member_id, added_by_user_id = o.added_by_user_id, added_at = o.added_at,
        updated_by_member_id = case when n.quantity is distinct from o.quantity then v_member else o.updated_by_member_id end,
        updated_by_user_id = case when n.quantity is distinct from o.quantity then v_user else o.updated_by_user_id end,
        line_updated_at = case when n.quantity is distinct from o.quantity then now() else o.line_updated_at end
      from jsonb_to_recordset(v_old) as o(product_id uuid, promotion_id uuid, unit_price bigint, tax_type text,
        price_includes_tax boolean, is_market_price boolean, added_by_member_id uuid, added_by_user_id uuid,
        added_at timestamptz, updated_by_member_id uuid, updated_by_user_id uuid, line_updated_at timestamptz, quantity numeric)
      where n.company_id = v_company and n.order_id = v_open.id and n.product_id = o.product_id
        and n.promotion_id is not distinct from o.promotion_id;
    update public.store_order_lines set added_by_member_id = v_member, added_by_user_id = v_user, added_at = now()
      where company_id = v_company and order_id = v_open.id and added_by_member_id is null;
    select count(*) filter (where not exists(select 1 from jsonb_to_recordset(v_old) as o(product_id uuid, promotion_id uuid)
             where o.product_id = l.product_id and o.promotion_id is not distinct from l.promotion_id)),
           count(*) filter (where exists(select 1 from jsonb_to_recordset(v_old) as o(product_id uuid, promotion_id uuid, quantity numeric)
             where o.product_id = l.product_id and o.promotion_id is not distinct from l.promotion_id and o.quantity is distinct from l.quantity))
      into v_added, v_changed from public.store_order_lines l where l.company_id = v_company and l.order_id = v_open.id;
    select count(*) into v_removed from jsonb_to_recordset(v_old) as o(product_id uuid, promotion_id uuid)
      where not exists(select 1 from public.store_order_lines l where l.company_id = v_company and l.order_id = v_open.id
        and l.product_id = o.product_id and l.promotion_id is not distinct from o.promotion_id);
    v_new := public.cx157_recompute_order(v_company, v_open.id);
    insert into public.store_order_change_events(company_id, order_id, kind, actor_member_id, actor_user_id, revision, detail)
      values (v_company, v_open.id, case when v_reopened then 'reopened' else 'edited' end, v_member, v_user, v_new.revision,
        jsonb_build_object('added', v_added, 'changed', v_changed, 'removed', v_removed));
    return v_result || jsonb_build_object('knownTotal', v_new.known_total, 'marketPricePending', v_new.has_market_price,
      'revision', v_new.revision, 'reopened', v_reopened);
  end if;

  ------------------------------------------------------------------ 새 주문 경로
  select * into v_open from public.store_orders where company_id = v_company and customer_id = v_customer
    and delivery_date = v_date and status in ('submitted','received')
    order by (status = 'submitted') desc, submitted_at desc limit 1 for update;
  if not found then
    v_result := public.cx157_call_inner(p_entry, p_request);
    update public.store_order_lines set added_by_member_id = v_member, added_by_user_id = v_user
      where company_id = v_company and order_id = (v_result->>'id')::uuid;
    insert into public.store_order_change_events(company_id, order_id, kind, actor_member_id, actor_user_id, revision, detail)
      values (v_company, (v_result->>'id')::uuid, 'created', v_member, v_user, (v_result->>'revision')::integer,
        jsonb_build_object('lines', jsonb_array_length(p_request->'p_lines')));
    return v_result;
  end if;

  -- 열린 주문이 있다 → 합치기
  if v_account is not null and v_open.store_account_id is not null and v_open.store_account_id <> v_account then raise exception 'open_order_other_account'; end if;
  if public.cx157_cutoff_passed(v_company, v_customer, v_date) then raise exception 'order_locked_cutoff'; end if;
  if v_open.status = 'received' then
    if v_policy = 'block' then raise exception 'order_locked_confirmed'; end if;
    if exists(select 1 from public.business_documents d where d.company_id = v_company and d.source_type = 'order'
      and d.source_key = 'order:' || v_open.id and d.status <> 'draft') then raise exception 'order_locked_document_confirmed'; end if;
    v_reopened := true;
  else
    update public.store_orders set open_slot = false where company_id = v_company and id = v_open.id; -- 새 줄 주문이 잠시 들어올 자리
  end if;
  select count(*) into v_prev_count from public.store_order_lines where company_id = v_company and order_id = v_open.id;

  -- 새로 담는 줄은 기존 엔진이 검증·가격 계산(임시 주문). 기존 줄은 손대지 않는다.
  v_result := public.cx157_call_inner(p_entry, p_request);
  for v_line in select * from public.store_order_lines where company_id = v_company and order_id = (v_result->>'id')::uuid loop
    select l.id into v_match from public.store_order_lines l where l.company_id = v_company and l.order_id = v_open.id
      and l.product_id = v_line.product_id and l.promotion_id is not distinct from v_line.promotion_id limit 1;
    if found then
      update public.store_order_lines set quantity = quantity + v_line.quantity,
          line_memo = coalesce(v_line.line_memo, line_memo),
          memo_kind = case when v_line.line_memo is not null then v_line.memo_kind else memo_kind end,
          memo_tags = case when v_line.line_memo is not null then v_line.memo_tags else memo_tags end,
          updated_by_member_id = v_member, updated_by_user_id = v_user, line_updated_at = now()
        where company_id = v_company and id = v_match;
    else
      update public.store_order_lines set order_id = v_open.id, added_by_member_id = v_member, added_by_user_id = v_user,
          added_at = now() where company_id = v_company and id = v_line.id;
    end if;
  end loop;
  select count(*) into v_count from public.store_order_lines where company_id = v_company and order_id = v_open.id;
  if v_count > 100 then raise exception 'Invalid order request'; end if;
  -- 임시 주문은 요청 기록·알림을 합쳐진 주문으로 옮긴 뒤 지운다.
  if v_token then
    update public.store_order_requests set order_id = v_open.id
      where company_id = v_company and link_id = v_link and idempotency_key = v_key;
  else
    update public.store_account_order_requests set order_id = v_open.id
      where company_id = v_company and idempotency_key = v_key;
  end if;
  update public.company_notifications set order_id = v_open.id
    where company_id = v_company and order_id = (v_result->>'id')::uuid;
  select request_memo into v_memo from public.store_orders where company_id = v_company and id = (v_result->>'id')::uuid;
  delete from public.store_orders where company_id = v_company and id = (v_result->>'id')::uuid;

  update public.store_orders set open_slot = true, status = 'submitted',
      needs_reconfirm = needs_reconfirm or v_reopened, revision = revision + 1,
      request_memo = left(case when nullif(btrim(v_memo), '') is null or v_memo = request_memo then request_memo
        when request_memo = '' then v_memo else request_memo || ' / ' || v_memo end, 500)
    where company_id = v_company and id = v_open.id;
  v_new := public.cx157_recompute_order(v_company, v_open.id);
  v_final := jsonb_build_object('id', v_new.id, 'revision', v_new.revision, 'knownTotal', v_new.known_total,
    'marketPricePending', v_new.has_market_price, 'promotionNotApplied', coalesce(v_result->'promotionNotApplied', '0'::jsonb),
    'merged', true, 'previousLineCount', v_prev_count, 'lineCount', v_count,
    'previousOrderedByMemberId', v_open.ordered_by_member_id, 'reopened', v_reopened);
  if v_token then
    update public.store_order_requests set result = v_final where company_id = v_company and link_id = v_link and idempotency_key = v_key;
  else
    update public.store_account_order_requests set result = v_final where company_id = v_company and idempotency_key = v_key;
  end if;
  insert into public.store_order_change_events(company_id, order_id, kind, actor_member_id, actor_user_id, revision, detail)
    values (v_company, v_new.id, case when v_reopened then 'reopened' else 'merged' end, v_member, v_user, v_new.revision,
      jsonb_build_object('previousLineCount', v_prev_count, 'lineCount', v_count));
  return v_final;
end $$;

revoke all on function public.place_store_order_core_v2(text, jsonb) from public, anon, authenticated;
grant execute on function public.place_store_order_core_v2(text, jsonb) to service_role;
revoke all on function public.cx157_order_rules(uuid, uuid), public.cx157_cutoff_passed(uuid, uuid, date), public.cx157_call_inner(text, jsonb),
  public.cx157_recompute_order(uuid, uuid), public.store_orders_clear_reconfirm() from public, anon, authenticated, service_role;
revoke all on function public.store_open_order_state_v1(uuid, uuid, uuid, date) from public, anon, authenticated;
grant execute on function public.store_open_order_state_v1(uuid, uuid, uuid, date) to service_role;

notify pgrst, 'reload schema';
commit;
