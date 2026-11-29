\set ON_ERROR_STOP on
-- CX-157 PR1: 합성 스키마 + 주문 엔진 대역(stub)으로 껍데기 함수의 합치기·잠금·작성자·되돌리기 검증.
-- 실제 CX-75 엔진 본문은 이 시험 범위 밖(운영 적용 전 읽기 검증 항목).
create extension if not exists pgcrypto;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
create table public.store_order_settings(company_id uuid primary key, cutoff_days_before integer, cutoff_time time,
  minimum_amount bigint, minimum_policy text, delivery_fee bigint);
create table public.store_order_territory_rules(company_id uuid, territory_id uuid, cutoff_days_before integer, cutoff_time time,
  minimum_amount bigint, minimum_policy text, delivery_fee bigint);
create table public.store_order_customer_rules(company_id uuid, customer_id uuid, cutoff_days_before integer, cutoff_time time,
  minimum_amount bigint, minimum_policy text, delivery_fee bigint);
create table public.normalized_customers(company_id uuid, id uuid, delivery_territory_id uuid);
create table public.store_accounts(company_id uuid, id uuid, customer_id uuid, unique(company_id,id));
create table public.store_orders(
  id uuid primary key default gen_random_uuid(), company_id uuid not null, customer_id uuid not null, delivery_date date not null,
  status text not null default 'submitted' check (status in ('submitted','received','in_delivery','delivered','cancelled')),
  store_account_id uuid, ordered_by_member_id uuid, submitted_at timestamptz not null default clock_timestamp(),
  taxable_supply bigint not null default 0, exempt_supply bigint not null default 0, tax_amount bigint not null default 0,
  delivery_fee bigint not null default 0, known_total bigint not null default 0, has_market_price boolean not null default false,
  request_memo text not null default '', updated_at timestamptz not null default now(), revision integer not null default 1,
  unique(company_id,id));
create table public.store_order_lines(
  id uuid primary key default gen_random_uuid(), company_id uuid not null, order_id uuid not null,
  product_id uuid not null, promotion_id uuid, quantity numeric(14,3) not null check (quantity > 0 and quantity <= 100000),
  unit_price bigint, tax_type text not null, price_includes_tax boolean not null default false,
  supply_amount bigint generated always as (case when unit_price is null then null else round(unit_price * quantity)::bigint end) stored,
  tax_amount bigint generated always as (case when unit_price is null then null when tax_type='exempt' then 0 else round(round(unit_price*quantity)*0.1)::bigint end) stored,
  is_market_price boolean not null default false, line_memo text, memo_kind text, memo_tags text[],
  foreign key (company_id, order_id) references public.store_orders(company_id,id) on delete cascade);
create table public.store_account_order_requests(company_id uuid, idempotency_key uuid, order_id uuid, result jsonb,
  primary key(company_id, idempotency_key), foreign key (company_id, order_id) references public.store_orders(company_id,id));
create table public.company_notifications(id uuid primary key default gen_random_uuid(), company_id uuid, order_id uuid,
  foreign key (company_id, order_id) references public.store_orders(company_id,id) on delete cascade);
create table public.storefront_links(id uuid primary key default gen_random_uuid(), company_id uuid, customer_id uuid, token_hash text unique);
create table public.store_order_requests(company_id uuid, link_id uuid, idempotency_key uuid, order_id uuid, result jsonb,
  primary key(company_id, link_id, idempotency_key), foreign key (company_id, order_id) references public.store_orders(company_id,id));
create table public.business_documents(id uuid primary key default gen_random_uuid(), company_id uuid, source_type text, source_key text, status text);
-- 합성: 멤버 id = 사용자 id
create function public.self_order_member(p_company uuid, p_account uuid, p_user uuid) returns uuid language sql as $f$ select p_user $f$;
-- 주문 엔진 대역: 만들기 / 수정(줄 전체 교체, 단가는 2000으로 다시 계산) + 요청 기록 + 알림.
create function public.place_store_order_core_v2(p_entry text, p_request jsonb) returns jsonb language plpgsql security definer set search_path='' as $f$
declare o public.store_orders%rowtype; l jsonb; r jsonb; k uuid := (p_request->>'p_idempotency_key')::uuid; c uuid := (p_request->>'p_company')::uuid;
  v_link uuid; v_cust uuid; v_acc uuid := (p_request->>'p_store_account_id')::uuid; v_mem uuid;
begin
  if p_entry = 'place_store_catalog_member_order_v1' then  -- 실제 카탈로그 입구처럼 안쪽에서 공개 입구를 다시 부른다
    return public.place_store_order_core_v2('place_store_catalog_order_core_v1', p_request);
  end if;
  if p_request ? 'p_token_hash' then
    select id, company_id, customer_id into v_link, c, v_cust from public.storefront_links where token_hash = p_request->>'p_token_hash';
    v_mem := (p_request->>'p_member_id')::uuid;
    select result into r from public.store_order_requests where company_id=c and link_id=v_link and idempotency_key=k;
  else
    select a.customer_id into v_cust from public.store_accounts a where a.id = v_acc;
    v_mem := (p_request->>'p_auth_user_id')::uuid;
    select result into r from public.store_account_order_requests where company_id=c and idempotency_key=k;
  end if;
  if r is not null then return r; end if;
  perform pg_sleep(0.3); -- 동시 호출 경합 창을 넓힌다
  if p_request->>'p_order_id' is null then
    insert into public.store_orders(company_id,customer_id,delivery_date,store_account_id,ordered_by_member_id)
      values (c, v_cust, (p_request->>'p_delivery_date')::date, v_acc, v_mem) returning * into o;
    insert into public.company_notifications(company_id,order_id) values (c,o.id);
  else
    select * into o from public.store_orders where id=(p_request->>'p_order_id')::uuid for update;
    if o.status<>'submitted' or o.revision<>(p_request->>'p_expected_revision')::integer then raise exception 'Order cannot be edited'; end if;
    delete from public.store_order_lines where order_id=o.id;
    update public.store_orders set revision=revision+1 where id=o.id returning * into o;
  end if;
  for l in select * from jsonb_array_elements(p_request->'p_lines') loop
    insert into public.store_order_lines(company_id,order_id,product_id,promotion_id,quantity,unit_price,tax_type,line_memo)
      values (c,o.id,(l->>'productId')::uuid,nullif(l->>'promotionId','')::uuid,(l->>'quantity')::numeric,
        case when p_request->>'p_order_id' is null then (l->>'price')::bigint else 2000 end,'taxable',l->'memo'->>'text');
  end loop;
  r := jsonb_build_object('id',o.id,'revision',o.revision,'knownTotal',0,'marketPricePending',false,'promotionNotApplied',0);
  if p_request ? 'p_token_hash' then insert into public.store_order_requests values (c,v_link,k,o.id,r);
  else insert into public.store_account_order_requests values (c,k,o.id,r); end if;
  return r;
end $f$;
-- 공개 입구 대역(CX-75 래퍼와 같은 모양)
create function public.place_store_account_order(p_company uuid, p_delivery_date date, p_lines jsonb, p_idempotency_key uuid,
  p_order_id uuid, p_expected_revision integer, p_memo text, p_store_account_id uuid, p_auth_user_id uuid) returns jsonb
language sql security invoker set search_path='' as $f$
  select public.place_store_order_core_v2('place_store_account_order', jsonb_build_object('p_company',p_company,'p_delivery_date',p_delivery_date,
    'p_lines',p_lines,'p_idempotency_key',p_idempotency_key,'p_order_id',p_order_id,'p_expected_revision',p_expected_revision,
    'p_memo',p_memo,'p_store_account_id',p_store_account_id,'p_auth_user_id',p_auth_user_id)) $f$;
grant execute on function public.place_store_account_order(uuid,date,jsonb,uuid,uuid,integer,text,uuid,uuid) to service_role;
create function public.place_store_catalog_member_order_v1(p_token_hash text, p_delivery_date date, p_lines jsonb, p_idempotency_key uuid,
  p_order_id uuid, p_expected_revision integer, p_memo text, p_store_account_id uuid, p_member_id uuid, p_auth_user_id uuid) returns jsonb
language sql security invoker set search_path='' as $f$
  select public.place_store_order_core_v2('place_store_catalog_member_order_v1', jsonb_build_object('p_token_hash',p_token_hash,'p_delivery_date',p_delivery_date,
    'p_lines',p_lines,'p_idempotency_key',p_idempotency_key,'p_order_id',p_order_id,'p_expected_revision',p_expected_revision,
    'p_memo',p_memo,'p_store_account_id',p_store_account_id,'p_member_id',p_member_id,'p_auth_user_id',p_auth_user_id)) $f$;
grant execute on function public.place_store_catalog_member_order_v1(text,date,jsonb,uuid,uuid,integer,text,uuid,uuid,uuid) to service_role;
grant usage on schema public to service_role;

insert into public.store_order_settings values ('00000000-0000-4000-8000-000000000001',1,'22:00',0,'notice',0);
insert into public.normalized_customers values ('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',null);
insert into public.storefront_links values ('60000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','tokenhash');
insert into public.store_accounts values ('00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001');

\ir 2026-11-29-CX-157-one-order-per-store-day.sql

-- service_role 로 실행해 권한 경계도 함께 본다(합성 테이블 권한은 열어 둠).
grant all on all tables in schema public to service_role;
set role service_role;
do $$
declare
  c constant uuid := '00000000-0000-4000-8000-000000000001'; a constant uuid := '20000000-0000-4000-8000-000000000001';
  m1 constant uuid := '30000000-0000-4000-8000-000000000001'; m2 constant uuid := '30000000-0000-4000-8000-000000000002';
  p1 constant uuid := '40000000-0000-4000-8000-000000000001'; p2 constant uuid := '40000000-0000-4000-8000-000000000002';
  p3 constant uuid := '40000000-0000-4000-8000-000000000003';
  d date := current_date + 3; r jsonb; r2 jsonb; oid uuid;
begin
  -- 1) 점주가 먼저 주문 → 새 주문 1개, 줄 작성자 기록
  r := public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',2,'price',1000),
    jsonb_build_object('productId',p2,'quantity',1,'price',500)),gen_random_uuid(),null,null,'',a,m1);
  oid := (r->>'id')::uuid;
  assert (select count(*) from public.store_orders where status='submitted')=1;
  assert (select bool_and(added_by_member_id=m1) from public.store_order_lines where order_id=oid);
  -- 2) 직원이 같은 날 주문 → 같은 주문에 합쳐짐, 같은 품목 수량 합산, 기존 단가 유지, 새 줄은 그 시점 가격
  r2 := public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',3,'price',9999),
    jsonb_build_object('productId',p3,'quantity',1,'price',700)),'50000000-0000-4000-8000-000000000001',null,null,'',a,m2);
  assert (r2->>'id')::uuid = oid and (r2->>'merged')::boolean and (r2->>'previousLineCount')::int=2 and (r2->>'lineCount')::int=3;
  assert (select count(*) from public.store_orders)=1, 'temp order must be removed';
  assert (select quantity from public.store_order_lines where order_id=oid and product_id=p1)=5;
  assert (select unit_price from public.store_order_lines where order_id=oid and product_id=p1)=1000, 'existing price kept';
  assert (select unit_price from public.store_order_lines where order_id=oid and product_id=p3)=700;
  assert (select added_by_member_id from public.store_order_lines where order_id=oid and product_id=p3)=m2;
  assert (select updated_by_member_id from public.store_order_lines where order_id=oid and product_id=p1)=m2;
  assert (select added_by_member_id from public.store_order_lines where order_id=oid and product_id=p1)=m1;
  assert (select known_total from public.store_orders where id=oid) = (select sum(supply_amount + tax_amount) from public.store_order_lines where order_id=oid);
  assert (select revision from public.store_orders where id=oid)=2 and (r2->>'revision')::int=2, 'revision after merge';
  assert (select count(*) from public.company_notifications where order_id=oid)=2, 'notifications repointed';
  assert (select count(*) from public.store_order_change_events where order_id=oid)=2, 'created + merged events';
  -- 3) 같은 키 재시도 → 같은 결과, 더 안 합쳐짐
  assert public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',3,'price',9999),
    jsonb_build_object('productId',p3,'quantity',1,'price',700)),'50000000-0000-4000-8000-000000000001',null,null,'',a,m2) = r2;
  assert (select quantity from public.store_order_lines where order_id=oid and product_id=p1)=5;
  -- 4) 수정: 기존 줄 단가는 되돌리고, 오래된 revision 은 충돌
  r := public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',4),
    jsonb_build_object('productId',p3,'quantity',1)),gen_random_uuid(),oid,2,'',a,m1);
  assert (select unit_price from public.store_order_lines where order_id=oid and product_id=p1)=1000
     and (select unit_price from public.store_order_lines where order_id=oid and product_id=p3)=700, 'prices restored after edit';
  assert (select count(*) from public.store_order_lines where order_id=oid)=2 and (r->>'revision')::int=3;
  begin
    perform public.place_store_account_order(c,d,'[{"productId":"40000000-0000-4000-8000-000000000001","quantity":1}]',gen_random_uuid(),oid,2,'',a,m2);
    raise exception 'stale_accepted';
  exception when raise_exception then assert sqlerrm='order_revision_conflict'; end;
  -- 5) 고객사 확인(received) 뒤 추가 → 기본안: 같은 주문이 다시 submitted + 재확인 배지
  update public.store_orders set status='received' where id=oid;
  insert into public.business_documents(company_id,source_type,source_key,status) values (c,'order','order:'||oid,'draft');
  r := public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p2,'quantity',1,'price',500)),gen_random_uuid(),null,null,'',a,m2);
  assert (r->>'id')::uuid=oid and (r->>'reopened')::boolean;
  assert (select status from public.store_orders where id=oid)='submitted' and (select needs_reconfirm from public.store_orders where id=oid);
  update public.store_orders set status='received' where id=oid;
  assert not (select needs_reconfirm from public.store_orders where id=oid), 'badge cleared on re-confirm';
  -- 6) 설정을 'block' 으로 바꾸면 확인 뒤 수정 거부
  update public.store_order_settings set reconfirm_policy='block';
  begin
    perform public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p2,'quantity',1,'price',500)),gen_random_uuid(),null,null,'',a,m2);
    raise exception 'block_ignored';
  exception when raise_exception then assert sqlerrm='order_locked_confirmed'; end;
  assert (public.store_open_order_state_v1(c,a,m1,d)->>'lockReason')='confirmed';
  update public.store_order_settings set reconfirm_policy='reopen';
  -- 7) 확정된 전표가 있으면 다시 열지 않음
  update public.business_documents set status='confirmed';
  begin
    perform public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p2,'quantity',1,'price',500)),gen_random_uuid(),null,null,'',a,m2);
    raise exception 'confirmed_doc_reopened';
  exception when raise_exception then assert sqlerrm='order_locked_document_confirmed'; end;
  -- 8) 마감 뒤: 마감 일수를 크게 잡아 이미 지난 상태로 만들면 추가 거부
  update public.store_order_settings set cutoff_days_before=10;
  begin
    perform public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p2,'quantity',1,'price',500)),gen_random_uuid(),null,null,'',a,m2);
    raise exception 'after_cutoff_accepted';
  exception when raise_exception then assert sqlerrm='order_locked_cutoff'; end;
  assert (public.store_open_order_state_v1(c,a,m1,d)->>'lockReason')='cutoff';
end $$;
reset role;

-- 링크(토큰) 입구: 카탈로그 입구는 안쪽에서 공개 입구를 다시 부르지만 두 번 합치지 않는다.
set role service_role;
do $$
declare
  c constant uuid := '00000000-0000-4000-8000-000000000001'; a constant uuid := '20000000-0000-4000-8000-000000000001';
  m1 constant uuid := '30000000-0000-4000-8000-000000000001'; m2 constant uuid := '30000000-0000-4000-8000-000000000002';
  p1 constant uuid := '40000000-0000-4000-8000-000000000001'; p2 constant uuid := '40000000-0000-4000-8000-000000000002';
  d date := current_date + 5; r jsonb; r2 jsonb; oid uuid;
begin
  update public.store_order_settings set cutoff_days_before = 1;
  r := public.place_store_catalog_member_order_v1('tokenhash',d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',2,'price',1000)),
    gen_random_uuid(),null,null,'',a,m1,m1);
  oid := (r->>'id')::uuid;
  r2 := public.place_store_catalog_member_order_v1('tokenhash',d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1,'price',8888),
    jsonb_build_object('productId',p2,'quantity',1,'price',300)),'50000000-0000-4000-8000-000000000002',null,null,'',a,m2,m2);
  assert (r2->>'id')::uuid = oid and (r2->>'merged')::boolean, 'token entry merged';
  assert (select count(*) from public.store_orders where delivery_date = d) = 1, 'one order for the token day';
  assert (select quantity from public.store_order_lines where order_id=oid and product_id=p1) = 3, 'merged once, not twice';
  assert (select unit_price from public.store_order_lines where order_id=oid and product_id=p1) = 1000;
  assert (select count(*) from public.store_order_change_events where order_id=oid) = 2, 'nested call logged once';
  assert public.place_store_catalog_member_order_v1('tokenhash',d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1,'price',8888),
    jsonb_build_object('productId',p2,'quantity',1,'price',300)),'50000000-0000-4000-8000-000000000002',null,null,'',a,m2,m2) = r2, 'token replay';
  assert (select quantity from public.store_order_lines where order_id=oid and product_id=p1) = 3, 'replay did not merge again';
end $$;
reset role;

-- 권한: 껍데기는 service_role 만, 안쪽·보조 함수는 아무도 직접 못 부른다.
do $$ begin
  assert has_function_privilege('service_role','public.place_store_order_core_v2(text,jsonb)','execute');
  assert not has_function_privilege('anon','public.place_store_order_core_v2(text,jsonb)','execute');
  assert not has_function_privilege('service_role','public.cx157_place_store_order_core_v2_inner(text,jsonb)','execute');
  assert not has_function_privilege('service_role','public.cx157_recompute_order(uuid,uuid)','execute');
  assert has_function_privilege('service_role','public.store_open_order_state_v1(uuid,uuid,uuid,date)','execute');
  assert not has_function_privilege('authenticated','public.store_open_order_state_v1(uuid,uuid,uuid,date)','execute');
end $$;
-- 인덱스: 껍데기를 거치지 않는 직접 삽입도 같은 매장·배송일 열린 주문 2개는 거부
do $$ begin
  begin
    insert into public.store_orders(company_id,customer_id,delivery_date) values ('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',current_date+9);
    insert into public.store_orders(company_id,customer_id,delivery_date) values ('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',current_date+9);
    raise exception 'duplicate_open_accepted';
  exception when unique_violation then null; end;
end $$;

\ir 2026-11-29-CX-157-one-order-per-store-day.down.sql
do $$ begin
  assert to_regprocedure('public.cx157_place_store_order_core_v2_inner(text,jsonb)') is null;
  assert to_regprocedure('public.place_store_order_core_v2(text,jsonb)') is not null;
  assert not exists(select 1 from information_schema.columns where table_name='store_orders' and column_name='open_slot');
end $$;
select 'CX-157 PR1 PG17 checks passed' as result;
