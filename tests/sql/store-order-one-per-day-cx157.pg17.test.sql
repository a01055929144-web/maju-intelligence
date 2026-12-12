\set ON_ERROR_STOP on
-- CX-157: 실제 주문 엔진(S-2a 계정 주문·링크/카탈로그 입구·CX-75·CX-117) 위에서 1매장·1배송일 1주문 검증.
-- store-order-core-cx75 시험 다음에 같은 일회용 DB(store_member_order_test)에서 실행한다.
do $$ begin
  if current_database()<>'store_member_order_test' or current_setting('server_version_num')::int/10000<>17
    then raise exception 'cx157_disposable_pg17_required'; end if;
end $$;
create extension if not exists dblink;
alter table public.product_catalog add column if not exists order_cutoff_days_before smallint, add column if not exists order_cutoff_time time;
-- 이전 시험이 남긴 같은 매장·배송일 중복 접수 주문은 시험 자료이므로 취소 처리(운영 적용 전 점검 쿼리와 같은 조건).
update public.store_orders set status='cancelled' where status='submitted';
\ir ../../docs/sql-drafts/2026-11-18-CX-75-common-order-core.sql
\ir ../../docs/sql-drafts/2026-11-22-CX-117-product-order-cutoff.sql
update public.store_order_settings set unified_order_core_enabled=true;
\ir ../../docs/sql-drafts/2026-11-29-CX-157-one-order-per-store-day.sql

-- 값이 다른 두 번째 상품(고정가 800)
insert into public.product_catalog(id,company_id,purchase_product_name,purchase_price,sales_unit,tax_type)
values('60000000-0000-4000-8000-0000000000a2','00000000-0000-4000-8000-000000000001','CX157 second',500,'BOX','exempt');
insert into public.pricing_items(company_id,product_id,price)
values('00000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-0000000000a2',800)
on conflict(company_id,product_id) do update set price=excluded.price;

-- (1) 점주·직원 주문 → 한 주문, 기존 줄 단가 보존, 작성자, 같은 키 재시도, 다른 내용 같은 키 충돌
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a constant uuid:='30000000-0000-4000-8000-000000000001';
  ou constant uuid:='50000000-0000-4000-8000-000000000001'; su constant uuid:='50000000-0000-4000-8000-000000000002';
  p1 constant uuid:='60000000-0000-4000-8000-000000000001'; p2 constant uuid:='60000000-0000-4000-8000-0000000000a2';
  d constant date:='2099-01-12'; k2 constant uuid:=gen_random_uuid();
  r1 jsonb; r2 jsonb; r2b jsonb; o uuid;
begin
  r1:=public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',2)),gen_random_uuid(),null,null,'',a,ou);
  o:=(r1->>'id')::uuid;
  update public.pricing_items set price=1500 where company_id=c and product_id=p1;   -- 그 사이 단가표가 바뀜
  r2:=public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1),
    jsonb_build_object('productId',p2,'quantity',3)),k2,null,null,'',a,su);
  if (r2->>'id')::uuid<>o or not (r2->>'merged')::boolean or (r2->>'previousLineCount')::int<>1 or (r2->>'lineCount')::int<>2
    then raise exception 'cx157_merge_result_%',r2; end if;
  if (select count(*) from public.store_orders where company_id=c and customer_id='20000000-0000-4000-8000-000000000001' and delivery_date=d and status='submitted')<>1
    then raise exception 'cx157_not_single_open_order'; end if;
  if (select quantity from public.store_order_lines where order_id=o and product_id=p1)<>3
    or (select unit_price from public.store_order_lines where order_id=o and product_id=p1)<>1200
    or (select unit_price from public.store_order_lines where order_id=o and product_id=p2)<>800
    then raise exception 'cx157_price_or_quantity'; end if;
  if (select known_total from public.store_orders where id=o)<>3*1200+3*800 or (r2->>'knownTotal')::bigint<>3*1200+3*800
    then raise exception 'cx157_total_%',r2; end if;
  if (select added_by_user_id from public.store_order_lines where order_id=o and product_id=p2)<>su
    or (select added_by_user_id from public.store_order_lines where order_id=o and product_id=p1)<>ou
    or (select updated_by_user_id from public.store_order_lines where order_id=o and product_id=p1)<>su
    then raise exception 'cx157_authors'; end if;
  r2b:=public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1),
    jsonb_build_object('productId',p2,'quantity',3)),k2,null,null,'',a,su);
  if r2b<>r2 or (select quantity from public.store_order_lines where order_id=o and product_id=p1)<>3 then raise exception 'cx157_replay_%_%',r2,r2b; end if;
  begin
    perform public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',9)),k2,null,null,'',a,su);
    raise exception 'cx157_conflict_missed';
  exception when raise_exception then if sqlerrm<>'Idempotency conflict' then raise; end if; end;
end $$;

-- (2) 수정 경로: 최종 결과가 멱등 기록에 저장 → 같은 키 재시도 = 같은 금액·revision·reopened (검토 1)
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a constant uuid:='30000000-0000-4000-8000-000000000001';
  ou constant uuid:='50000000-0000-4000-8000-000000000001';
  p1 constant uuid:='60000000-0000-4000-8000-000000000001'; p2 constant uuid:='60000000-0000-4000-8000-0000000000a2';
  d constant date:='2099-01-12'; o uuid; rev int; k uuid:=gen_random_uuid(); e1 jsonb; e2 jsonb; lines jsonb;
begin
  select id,revision into o,rev from public.store_orders where company_id=c and delivery_date=d and status='submitted';
  lines:=jsonb_build_array(jsonb_build_object('productId',p1,'quantity',4),jsonb_build_object('productId',p2,'quantity',1));
  e1:=public.place_store_account_order(c,d,lines,k,o,rev,'',a,ou);
  if (e1->>'knownTotal')::bigint<>4*1200+800 or (select known_total from public.store_orders where id=o)<>4*1200+800
    or (select unit_price from public.store_order_lines where order_id=o and product_id=p1)<>1200
    then raise exception 'cx157_edit_total_%',e1; end if;
  e2:=public.place_store_account_order(c,d,lines,k,o,rev,'',a,ou);
  if e2<>e1 or (e2->>'knownTotal')::bigint<>(select known_total from public.store_orders where id=o)
    or (e2->>'revision')::int<>(select revision from public.store_orders where id=o)
    then raise exception 'cx157_edit_replay_%_%',e1,e2; end if;
  if (select result from public.store_account_order_requests where company_id=c and idempotency_key=k)<>e1 then raise exception 'cx157_engine_record_not_final'; end if;
  -- 확인(received) 후 수정 → 재개방, 같은 키 재시도도 reopened 유지
  update public.store_orders set status='received' where id=o;
  rev:=(select revision from public.store_orders where id=o); k:=gen_random_uuid();
  lines:=jsonb_build_array(jsonb_build_object('productId',p1,'quantity',5),jsonb_build_object('productId',p2,'quantity',1));
  e1:=public.place_store_account_order(c,d,lines,k,o,rev,'',a,ou);
  if not (e1->>'reopened')::boolean or (select status from public.store_orders where id=o)<>'submitted' or not (select needs_reconfirm from public.store_orders where id=o)
    then raise exception 'cx157_reopen_%',e1; end if;
  if public.place_store_account_order(c,d,lines,k,o,rev,'',a,ou)<>e1 then raise exception 'cx157_reopen_replay'; end if;
  begin
    perform public.place_store_account_order(c,d,lines,gen_random_uuid(),o,rev,'',a,ou);   -- 낡은 revision
    raise exception 'cx157_stale_missed';
  exception when raise_exception then if sqlerrm<>'order_revision_conflict' then raise; end if; end;
end $$;

-- (3) 확정 전표는 상태(submitted)와 무관하게 잠금: 쓰기 두 경로와 상태 함수가 같은 판정 (검토 2)
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a constant uuid:='30000000-0000-4000-8000-000000000001';
  ou constant uuid:='50000000-0000-4000-8000-000000000001'; p1 constant uuid:='60000000-0000-4000-8000-000000000001';
  d constant date:='2099-01-12'; o uuid; rev int; st jsonb;
begin
  select id,revision into o,rev from public.store_orders where company_id=c and delivery_date=d and status='submitted';
  begin
    insert into public.business_documents(company_id,document_type,document_number,status,partner_name_snapshot,source_type,source_id,source_key,created_by_name,customer_id)
      values(c,'sale','CX157-T1','confirmed','cx157','order',o,'order:'||o,'cx157','20000000-0000-4000-8000-000000000001');
    st:=public.store_open_order_state_v1(c,a,ou,d);
    if not (st->>'locked')::boolean or st->>'lockReason'<>'document_confirmed' then raise exception 'cx157_state_doc_%',st; end if;
    begin perform public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1)),gen_random_uuid(),null,null,'',a,ou);
      raise exception 'cx157_merge_doc_missed'; exception when raise_exception then if sqlerrm<>'order_locked_document_confirmed' then raise; end if; end;
    begin perform public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1)),gen_random_uuid(),o,rev,'',a,ou);
      raise exception 'cx157_edit_doc_missed'; exception when raise_exception then if sqlerrm<>'order_locked_document_confirmed' then raise; end if; end;
    raise exception 'cx157_test_rollback';
  exception when raise_exception then if sqlerrm<>'cx157_test_rollback' then raise; end if; end;
end $$;

-- (4) 휴무일: 상태 함수와 쓰기 경로가 엔진과 같은 판정 (검토 6)
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a constant uuid:='30000000-0000-4000-8000-000000000001';
  ou constant uuid:='50000000-0000-4000-8000-000000000001'; p1 constant uuid:='60000000-0000-4000-8000-000000000001';
  d constant date:='2099-01-12'; st jsonb;
begin
  begin
    insert into public.store_order_holidays(company_id,kind,holiday_date,label) values(c,'date',d,'cx157');
    st:=public.store_open_order_state_v1(c,a,ou,d);
    if not (st->>'locked')::boolean or st->>'lockReason'<>'delivery_day' then raise exception 'cx157_state_holiday_%',st; end if;
    begin perform public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1)),gen_random_uuid(),null,null,'',a,ou);
      raise exception 'cx157_merge_holiday_missed'; exception when raise_exception then if sqlerrm not in ('order_locked_delivery_day','Delivery date unavailable') then raise; end if; end;
    raise exception 'cx157_test_rollback';
  exception when raise_exception then if sqlerrm<>'cx157_test_rollback' then raise; end if; end;
  st:=public.store_open_order_state_v1(c,a,ou,d);
  if (st->>'locked')::boolean then raise exception 'cx157_state_not_restored_%',st; end if;
end $$;

-- (4b) 휴무 weekly·fixed, 고객 요일 규칙이 권역 규칙보다 우선
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a constant uuid:='30000000-0000-4000-8000-000000000001';
  ou constant uuid:='50000000-0000-4000-8000-000000000001'; cust constant uuid:='20000000-0000-4000-8000-000000000001';
  d constant date:='2099-01-12'; dow smallint:=extract(dow from date '2099-01-12')::smallint; st jsonb; other_territory uuid;
begin
  begin   -- 매주 같은 요일 휴무
    insert into public.store_order_holidays(company_id,kind,weekday,label) values(c,'weekly',dow,'cx157');
    st:=public.store_open_order_state_v1(c,a,ou,d);
    if not (st->>'locked')::boolean or st->>'lockReason'<>'delivery_day' then raise exception 'cx157_weekly_holiday_%',st; end if;
    raise exception 'cx157_test_rollback';
  exception when raise_exception then if sqlerrm<>'cx157_test_rollback' then raise; end if; end;
  begin   -- 매년 같은 월·일 휴무
    insert into public.store_order_holidays(company_id,kind,month,day,label) values(c,'fixed',extract(month from d)::smallint,extract(day from d)::smallint,'cx157');
    st:=public.store_open_order_state_v1(c,a,ou,d);
    if not (st->>'locked')::boolean or st->>'lockReason'<>'delivery_day' then raise exception 'cx157_fixed_holiday_%',st; end if;
    raise exception 'cx157_test_rollback';
  exception when raise_exception then if sqlerrm<>'cx157_test_rollback' then raise; end if; end;
  select t.id into other_territory from public.delivery_territories t where t.company_id=c
    and t.id is distinct from (select delivery_territory_id from public.normalized_customers where id=cust) limit 1;
  if other_territory is not null then
    begin   -- 다른 권역의 휴무는 이 매장에 영향 없음
      insert into public.store_order_holidays(company_id,territory_id,kind,holiday_date,label) values(c,other_territory,'date',d,'cx157-other');
      st:=public.store_open_order_state_v1(c,a,ou,d);
      if (st->>'locked')::boolean then raise exception 'cx157_other_territory_holiday_%',st; end if;
      raise exception 'cx157_test_rollback';
    exception when raise_exception then if sqlerrm<>'cx157_test_rollback' then raise; end if; end;
  end if;
  begin   -- 고객 규칙의 배송 요일이 있으면 권역 규칙보다 우선: 그 요일이 아니면 잠김
    insert into public.store_order_customer_rules(company_id,customer_id,delivery_weekdays) values(c,cust,array[((dow+1)%7)::smallint])
      on conflict(company_id,customer_id) do update set delivery_weekdays=excluded.delivery_weekdays;
    st:=public.store_open_order_state_v1(c,a,ou,d);
    if not (st->>'locked')::boolean or st->>'lockReason'<>'delivery_day' then raise exception 'cx157_customer_weekday_priority_%',st; end if;
    -- 고객 규칙이 그 요일이면 권역 규칙이 달라도 열림
    update public.store_order_customer_rules set delivery_weekdays=array[dow] where company_id=c and customer_id=cust;
    update public.store_order_territory_rules set delivery_weekdays=array[((dow+2)%7)::smallint] where company_id=c;
    st:=public.store_open_order_state_v1(c,a,ou,d);
    if (st->>'locked')::boolean then raise exception 'cx157_customer_weekday_open_%',st; end if;
    raise exception 'cx157_test_rollback';
  exception when raise_exception then if sqlerrm<>'cx157_test_rollback' then raise; end if; end;
end $$;

-- (5) 마감: 같은 판정
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a constant uuid:='30000000-0000-4000-8000-000000000001';
  ou constant uuid:='50000000-0000-4000-8000-000000000001'; p1 constant uuid:='60000000-0000-4000-8000-000000000001';
  d constant date:='2099-01-12'; st jsonb;
begin
  begin
    update public.store_order_settings set cutoff_days_before=1,cutoff_time='00:00' where company_id=c;
    update public.store_order_customer_rules set cutoff_days_before=1,cutoff_time='00:00' where company_id=c;
    update public.store_order_territory_rules set cutoff_days_before=1,cutoff_time='00:00' where company_id=c;
    update public.store_orders set delivery_date=(clock_timestamp() at time zone 'Asia/Seoul')::date+1 where company_id=c and delivery_date=d and status='submitted';
    st:=public.store_open_order_state_v1(c,a,ou,(clock_timestamp() at time zone 'Asia/Seoul')::date+1);
    if not (st->>'locked')::boolean or st->>'lockReason'<>'cutoff' then raise exception 'cx157_state_cutoff_%',st; end if;
    raise exception 'cx157_test_rollback';
  exception when raise_exception then if sqlerrm<>'cx157_test_rollback' then raise; end if; end;
end $$;

-- (5b) 마감 직전·직후(KST): 같은 판정이 상태 함수와 쓰기 경로에 적용
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a constant uuid:='30000000-0000-4000-8000-000000000001';
  ou constant uuid:='50000000-0000-4000-8000-000000000001'; p1 constant uuid:='60000000-0000-4000-8000-000000000001';
  d constant date:='2099-01-12'; tomorrow date:=(clock_timestamp() at time zone 'Asia/Seoul')::date+1; st jsonb; o uuid;
begin
  select id into o from public.store_orders where company_id=c and delivery_date=d and status='submitted';
  begin   -- 직전: 마감 하루 전 23:59:59 → 아직 열림
    update public.store_order_settings set cutoff_days_before=1,cutoff_time='23:59:59' where company_id=c;
    update public.store_order_customer_rules set cutoff_days_before=1,cutoff_time='23:59:59' where company_id=c;
    update public.store_order_territory_rules set cutoff_days_before=1,cutoff_time='23:59:59' where company_id=c;
    update public.store_orders set delivery_date=tomorrow where id=o;
    if public.cx157_cutoff_passed(c,'20000000-0000-4000-8000-000000000001',tomorrow) then raise exception 'cx157_cutoff_before_passed'; end if;
    raise exception 'cx157_test_rollback';
  exception when raise_exception then if sqlerrm<>'cx157_test_rollback' then raise; end if; end;
  begin   -- 직후: 마감 하루 전 00:00:00 → 이미 지남. 상태 함수와 쓰기(합치기·수정) 모두 잠김
    update public.store_order_settings set cutoff_days_before=1,cutoff_time='00:00:00' where company_id=c;
    update public.store_order_customer_rules set cutoff_days_before=1,cutoff_time='00:00:00' where company_id=c;
    update public.store_order_territory_rules set cutoff_days_before=1,cutoff_time='00:00:00' where company_id=c;
    update public.store_orders set delivery_date=tomorrow where id=o;
    st:=public.store_open_order_state_v1(c,a,ou,tomorrow);
    if not (st->>'locked')::boolean or st->>'lockReason'<>'cutoff' then raise exception 'cx157_cutoff_after_%',st; end if;
    begin perform public.place_store_account_order(c,tomorrow,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1)),gen_random_uuid(),null,null,'',a,ou);
      raise exception 'cx157_cutoff_merge_missed'; exception when raise_exception then if sqlerrm<>'order_locked_cutoff' then raise; end if; end;
    begin perform public.place_store_account_order(c,tomorrow,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1)),gen_random_uuid(),o,(select revision from public.store_orders where id=o),'',a,ou);
      raise exception 'cx157_cutoff_edit_missed'; exception when raise_exception then if sqlerrm<>'order_locked_cutoff' then raise; end if; end;
    raise exception 'cx157_test_rollback';
  exception when raise_exception then if sqlerrm<>'cx157_test_rollback' then raise; end if; end;
end $$;

-- (6) 최소금액(block)은 기존 줄 단가를 보존한 "최종 합계"로 단 한 번 판정 (검토 4 재지적)
-- 한 시나리오를 하위 트랜잭션에서 실행하고 되돌린 뒤 최종 합계를 돌려준다.
create function public.zz_t157_rules_fp(p_company uuid) returns text language sql as $f$
  select md5(coalesce((select string_agg(t::text || ':' || t.xmin::text, '|' order by t::text) from public.store_order_settings t where t.company_id=p_company),'')
    || coalesce((select string_agg(t::text || ':' || t.xmin::text, '|' order by t::text) from public.store_order_customer_rules t where t.company_id=p_company),'')
    || coalesce((select string_agg(t::text || ':' || t.xmin::text, '|' order by t::text) from public.store_order_territory_rules t where t.company_id=p_company),'')) $f$;
create function public.zz_t157_min_case(p_mode text, p_p1_price bigint) returns bigint language plpgsql as $f$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a constant uuid:='30000000-0000-4000-8000-000000000001';
  su constant uuid:='50000000-0000-4000-8000-000000000002'; cust constant uuid:='20000000-0000-4000-8000-000000000001';
  p1 constant uuid:='60000000-0000-4000-8000-000000000001'; p2 constant uuid:='60000000-0000-4000-8000-0000000000a2';
  d constant date:='2099-01-12'; o uuid; rev int; total bigint; r jsonb; fp text;
begin
  begin
    insert into public.store_order_customer_rules(company_id,customer_id,minimum_amount,minimum_policy) values(c,cust,5000,'block')
      on conflict(company_id,customer_id) do update set minimum_amount=5000,minimum_policy='block';
    select id,revision into o,rev from public.store_orders where company_id=c and delivery_date=d and status='submitted';
    update public.pricing_items set price=p_p1_price where company_id=c and product_id=p1;   -- 기존 품목의 오늘 가격이 오르거나 내림
    fp:=public.zz_t157_rules_fp(c);
    if p_mode='add' then
      r:=public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p2,'quantity',1)),gen_random_uuid(),null,null,'',a,su);
    elsif p_mode='edit' then
      r:=public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',5),jsonb_build_object('productId',p2,'quantity',2)),
        gen_random_uuid(),o,rev,'',a,su);
    elsif p_mode='edit_below' then   -- 최종 합계(800원)가 최소 미달 → 거부되어야 한다
      r:=public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p2,'quantity',1)),gen_random_uuid(),o,rev,'',a,su);
    end if;
    total:=(select known_total from public.store_orders where id=o);
    if public.zz_t157_rules_fp(c)<>fp then raise exception 'cx157_rule_rows_touched'; end if;   -- 설정 테이블은 읽기만(행·xmin 불변)
    if (r->>'knownTotal')::bigint is distinct from total then raise exception 'cx157_min_json_total_%_%',r,total; end if;
    raise exception 'cx157_rb';
  exception when raise_exception then if sqlerrm<>'cx157_rb' then raise; end if; end;
  return total;
end $f$;
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; cust constant uuid:='20000000-0000-4000-8000-000000000001';
  d constant date:='2099-01-12'; o uuid; rev int; st text; n_lines int; n_events int; n_ledger int; pol text; i int; k uuid:=gen_random_uuid(); fp text;
  a constant uuid:='30000000-0000-4000-8000-000000000001'; su constant uuid:='50000000-0000-4000-8000-000000000002';
  p2 constant uuid:='60000000-0000-4000-8000-0000000000a2'; r jsonb;
begin
  select id,revision into o,rev from public.store_orders where company_id=c and delivery_date=d and status='submitted';
  if (select known_total from public.store_orders where id=o)<>6800 then raise exception 'cx157_min_fixture_%',(select known_total from public.store_orders where id=o); end if;
  -- 가격 하락(1원)·상승(3000원) × 소액 추가·전체 수정: 최종 합계는 기존 단가 보존 7,600원
  if public.zz_t157_min_case('add',1)<>7600 or public.zz_t157_min_case('add',3000)<>7600
    or public.zz_t157_min_case('edit',1)<>7600 or public.zz_t157_min_case('edit',3000)<>7600
    then raise exception 'cx157_min_preserved_total'; end if;
  -- 최종 합계가 최소 미달이면 거부 + 원자 롤백(주문·줄·이력·멱등 기록·규칙 모두 그대로)
  for i in 1..2 loop
    select count(*) into n_lines from public.store_order_lines where order_id=o;
    select count(*) into n_events from public.store_order_change_events where order_id=o;
    select count(*) into n_ledger from public.store_order_request_results;
    begin
      insert into public.store_order_customer_rules(company_id,customer_id,minimum_amount,minimum_policy) values(c,cust,5000,'block')
        on conflict(company_id,customer_id) do update set minimum_amount=5000,minimum_policy='block';
      update public.pricing_items set price=case when i=1 then 1 else 3000 end where company_id=c and product_id='60000000-0000-4000-8000-000000000001';
      fp:=public.zz_t157_rules_fp(c);
      begin
        perform public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p2,'quantity',1)),k,o,rev,'',a,su);
        raise exception 'cx157_below_min_accepted';
      exception when raise_exception then if sqlerrm<>'Minimum order not met' then raise; end if; end;
      if public.zz_t157_rules_fp(c)<>fp then raise exception 'cx157_rule_rows_touched_on_reject'; end if;
      if coalesce(current_setting('cx157.final_total_check', true),'0')='1' then raise exception 'cx157_flag_leaked_after_reject'; end if;
      if (select known_total from public.store_orders where id=o)<>6800 or (select revision from public.store_orders where id=o)<>rev
        or (select count(*) from public.store_order_lines where order_id=o)<>n_lines
        or (select count(*) from public.store_order_change_events where order_id=o)<>n_events
        or (select count(*) from public.store_order_request_results)<>n_ledger
        or exists(select 1 from public.store_account_order_requests where company_id=c and idempotency_key=k)
        then raise exception 'cx157_below_min_not_atomic'; end if;
      raise exception 'cx157_test_rollback';
    exception when raise_exception then if sqlerrm<>'cx157_test_rollback' then raise; end if; end;
  end loop;
  -- 시험이 끝난 뒤 규칙·단가가 새지 않았는지
  if (select unit_price from public.store_order_lines where order_id=o and product_id='60000000-0000-4000-8000-000000000001')<>1200 then raise exception 'cx157_price_leak'; end if;
end $$;

-- (6b) 주문 처리 중 설정 테이블 행을 잠그지 않는다: 주문(합치기)을 끝내지 않은 채 다른 연결이 설정·규칙 행을 NOWAIT로 잠글 수 있어야 한다
create temporary table zz_t157_rule_backup as
  select * from public.store_order_customer_rules where company_id='00000000-0000-4000-8000-000000000001' and customer_id='20000000-0000-4000-8000-000000000001';
insert into public.store_order_customer_rules(company_id,customer_id,minimum_amount,minimum_policy)
  values('00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',1000,'block')
  on conflict(company_id,customer_id) do update set minimum_amount=1000,minimum_policy='block';
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a constant uuid:='30000000-0000-4000-8000-000000000001';
  su constant uuid:='50000000-0000-4000-8000-000000000002'; p2 constant uuid:='60000000-0000-4000-8000-0000000000a2';
  d constant date:='2099-01-12'; r jsonb; fp text; locked int;
begin
  fp:=public.zz_t157_rules_fp(c);
  perform dblink_connect('cx157_lock_a','dbname='||current_database());
  perform dblink_connect('cx157_lock_b','dbname='||current_database());
  perform dblink_exec('cx157_lock_a','begin');
  select x into r from dblink('cx157_lock_a',format('select public.place_store_account_order(%L::uuid,%L::date,%L::jsonb,%L::uuid,null,null,%L,%L::uuid,%L::uuid)',
    c,d,jsonb_build_array(jsonb_build_object('productId',p2,'quantity',1))::text,gen_random_uuid(),'',a,su)) as t(x jsonb);
  if not (r->>'merged')::boolean then raise exception 'cx157_lock_case_not_merged_%',r; end if;
  -- 주문 트랜잭션이 열려 있는 동안: 설정·규칙 행 잠금이 즉시 성공(대기·실패 없음)
  select x into locked from dblink('cx157_lock_b','select count(*)::int from (
      select 1 from public.store_order_settings where company_id='||quote_literal(c)||' for update nowait) s') as t(x int);
  if locked<>1 then raise exception 'cx157_settings_row_not_lockable'; end if;
  perform * from dblink('cx157_lock_b','select 1 from public.store_order_customer_rules where company_id='||quote_literal(c)||' for update nowait') as t(x int);
  perform * from dblink('cx157_lock_b','select 1 from public.store_order_territory_rules where company_id='||quote_literal(c)||' for update nowait') as t(x int);
  perform dblink_exec('cx157_lock_a','rollback');
  perform dblink_disconnect('cx157_lock_a'); perform dblink_disconnect('cx157_lock_b');
  if public.zz_t157_rules_fp(c)<>fp then raise exception 'cx157_rule_rows_changed_by_order'; end if;
end $$;
-- 시험이 바꾼 고객 규칙을 원래대로
delete from public.store_order_customer_rules where company_id='00000000-0000-4000-8000-000000000001' and customer_id='20000000-0000-4000-8000-000000000001';
insert into public.store_order_customer_rules select * from zz_t157_rule_backup;

-- (7) 링크(토큰) 입구와 카탈로그 입구(안쪽에서 공개 입구 재진입)도 한 주문에 합쳐지고 한 번만 더해진다
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a constant uuid:='30000000-0000-4000-8000-000000000001';
  ou constant uuid:='50000000-0000-4000-8000-000000000001'; om constant uuid:='40000000-0000-4000-8000-000000000001';
  p1 constant uuid:='60000000-0000-4000-8000-000000000001'; d constant date:='2099-01-26';
  o uuid; before_q numeric; r jsonb; r2 jsonb; k uuid:=gen_random_uuid();
begin
  -- 링크 입구 엔진은 문서 링크에 있는 품목(P1)만 값을 매기므로 P1만 담은 새 날짜로 시험한다.
  o:=(public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1)),gen_random_uuid(),null,null,'',a,ou)->>'id')::uuid;
  select quantity into before_q from public.store_order_lines where order_id=o and product_id=p1;
  r:=public.place_store_member_order(repeat('a',64),d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1)),k,null,null,'',a,om,ou);
  if (r->>'id')::uuid<>o or not (r->>'merged')::boolean then raise exception 'cx157_link_merge_%',r; end if;
  r2:=public.place_store_member_order(repeat('a',64),d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1)),k,null,null,'',a,om,ou);
  if r2<>r or (select quantity from public.store_order_lines where order_id=o and product_id=p1)<>before_q+1 then raise exception 'cx157_link_replay'; end if;
  r:=public.place_store_catalog_member_order_v1(repeat('c',64),d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',2)),gen_random_uuid(),null,null,'',a,om,ou);
  if (r->>'id')::uuid<>o or (select quantity from public.store_order_lines where order_id=o and product_id=p1)<>before_q+3
    or (select count(*) from public.store_orders where company_id=c and delivery_date=d and status='submitted')<>1
    then raise exception 'cx157_catalog_reentry_%',r; end if;
end $$;

-- (8) 동시 3명 주문 → 1주문 (실제 연결 3개), 이어서 취소와 2세션 동시(양방향)에서 교착 없음 (검토 3)
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a constant uuid:='30000000-0000-4000-8000-000000000001';
  ou constant uuid:='50000000-0000-4000-8000-000000000001'; su constant uuid:='50000000-0000-4000-8000-000000000002';
  p1 constant uuid:='60000000-0000-4000-8000-000000000001'; d constant date:='2099-01-19';
  q text; i int; res jsonb; o uuid; rev int; n int; waiting boolean; pid int; rc text;
begin
  for i in 1..3 loop
    perform dblink_connect('cx157_'||i,'dbname='||current_database());
  end loop;
  for i in 1..3 loop
    q:=format('select public.place_store_account_order(%L::uuid,%L::date,%L::jsonb,%L::uuid,null,null,%L,%L::uuid,%L::uuid)',
      c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',i))::text,gen_random_uuid(),'',a,case when i=2 then su else ou end);
    perform dblink_send_query('cx157_'||i,q);
  end loop;
  for i in 1..3 loop
    select x into res from dblink_get_result('cx157_'||i) as t(x jsonb);
    perform * from dblink_get_result('cx157_'||i) as t(x jsonb);
  end loop;
  select id,revision into o,rev from public.store_orders where company_id=c and delivery_date=d and status='submitted';
  select count(*) into n from public.store_orders where company_id=c and delivery_date=d and status='submitted';
  if n<>1 or (select quantity from public.store_order_lines where order_id=o and product_id=p1)<>6
    or (select count(*) from public.store_order_change_events where order_id=o)<>3 then raise exception 'cx157_concurrent_orders_%_%',n,o; end if;

  -- 방향 A: 취소가 계정·주문 잠금을 쥐고 있을 때 합치기 요청은 기다렸다가(교착 없이) 새 주문으로 간다.
  perform dblink_exec('cx157_1','begin');
  perform * from dblink('cx157_1',format('select public.cancel_store_account_order(%L::uuid,%L::uuid,%L::uuid,%L::uuid,%s,%L::uuid)',c,a,ou,o,rev,gen_random_uuid())) as t(x jsonb);
  select x into pid from dblink('cx157_2','select pg_backend_pid()') as t(x int);
  perform dblink_send_query('cx157_2',format('select public.place_store_account_order(%L::uuid,%L::date,%L::jsonb,%L::uuid,null,null,%L,%L::uuid,%L::uuid)',
    c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1))::text,gen_random_uuid(),'',a,su));
  for i in 1..100 loop select cardinality(pg_blocking_pids(pid))>0 into waiting; exit when waiting; perform pg_sleep(0.05); end loop;
  if not waiting then raise exception 'cx157_merge_did_not_wait_for_cancel'; end if;
  perform dblink_exec('cx157_1','commit');
  select x into res from dblink_get_result('cx157_2') as t(x jsonb);
  perform * from dblink_get_result('cx157_2') as t(x jsonb);
  if (select status from public.store_orders where id=o)<>'cancelled' or (res->>'id')::uuid=o
    or (select count(*) from public.store_orders where company_id=c and delivery_date=d and status='submitted')<>1
    then raise exception 'cx157_cancel_then_place_%',res; end if;

  -- 방향 B: 합치기가 잠금을 쥐고 있을 때 취소는 기다렸다가 낡은 revision으로 거부된다(교착 없음).
  select id,revision into o,rev from public.store_orders where company_id=c and delivery_date=d and status='submitted';
  perform dblink_exec('cx157_1','begin');
  perform * from dblink('cx157_1',format('select public.place_store_account_order(%L::uuid,%L::date,%L::jsonb,%L::uuid,null,null,%L,%L::uuid,%L::uuid)',
    c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1))::text,gen_random_uuid(),'',a,ou)) as t(x jsonb);
  select x into pid from dblink('cx157_2','select pg_backend_pid()') as t(x int);
  perform dblink_send_query('cx157_2',format('select public.cancel_store_account_order(%L::uuid,%L::uuid,%L::uuid,%L::uuid,%s,%L::uuid)',c,a,su,o,rev,gen_random_uuid()));
  for i in 1..100 loop select cardinality(pg_blocking_pids(pid))>0 into waiting; exit when waiting; perform pg_sleep(0.05); end loop;
  if not waiting then raise exception 'cx157_cancel_did_not_wait_for_merge'; end if;
  perform dblink_exec('cx157_1','commit');
  begin
    select x into res from dblink_get_result('cx157_2') as t(x jsonb);
    raise exception 'cx157_stale_cancel_accepted';
  exception when others then
    if sqlerrm like 'cx157_%' then raise; end if;
    if sqlerrm not like '%Order cannot be cancelled%' then raise exception 'cx157_unexpected_cancel_error_%',sqlerrm; end if;
  end;
  for i in 1..3 loop perform dblink_disconnect('cx157_'||i); end loop;
  if (select status from public.store_orders where id=o)<>'submitted' then raise exception 'cx157_order_state_after_race'; end if;
end $$;

-- (8b) 같은 회사·같은 권역의 서로 다른 두 매장이 동시에 주문(둘 다 커밋 전) → 서로 기다리지 않고, 설정·규칙 행 지문 불변
create temporary table zz_t157_terr_backup as select id, delivery_territory_id, delivery_base_address from public.normalized_customers where id='20000000-0000-4000-8000-000000000002';
update public.normalized_customers set delivery_base_address='synthetic', delivery_territory_id=(select delivery_territory_id from public.normalized_customers where id='20000000-0000-4000-8000-000000000001')
  where id='20000000-0000-4000-8000-000000000002';
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a1 constant uuid:='30000000-0000-4000-8000-000000000001'; a2 constant uuid:='30000000-0000-4000-8000-000000000002';
  u1 constant uuid:='50000000-0000-4000-8000-000000000001'; u2 constant uuid:='50000000-0000-4000-8000-000000000002';
  p1 constant uuid:='60000000-0000-4000-8000-000000000001'; d constant date:='2099-02-09';
  fp text; r1 jsonb; r2 jsonb; pid int; i int; busy int:=1;
begin
  if not exists(select 1 from public.store_accounts where id=a2 and company_id=c and status='active')
    or not exists(select 1 from public.store_account_members where store_account_id=a2 and auth_user_id=u2 and status='active')
    or (select count(distinct delivery_territory_id) from public.normalized_customers where id in ('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002'))<>1
    then raise exception 'cx157_second_store_fixture'; end if;
  fp:=public.zz_t157_rules_fp(c);
  perform dblink_connect('cx157_s1','dbname='||current_database());
  perform dblink_connect('cx157_s2','dbname='||current_database());
  perform dblink_exec('cx157_s1','begin'); perform dblink_exec('cx157_s2','begin');
  select x into r1 from dblink('cx157_s1',format('select public.place_store_account_order(%L::uuid,%L::date,%L::jsonb,%L::uuid,null,null,%L,%L::uuid,%L::uuid)',
    c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',2))::text,gen_random_uuid(),'',a1,u1)) as t(x jsonb);
  -- 첫 매장의 주문 트랜잭션이 열린 채로 두 번째 매장이 주문한다.
  select x into pid from dblink('cx157_s2','select pg_backend_pid()') as t(x int);
  perform dblink_send_query('cx157_s2',format('select public.place_store_account_order(%L::uuid,%L::date,%L::jsonb,%L::uuid,null,null,%L,%L::uuid,%L::uuid)',
    c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',3))::text,gen_random_uuid(),'',a2,u2));
  for i in 1..100 loop
    if cardinality(pg_blocking_pids(pid))>0 then raise exception 'cx157_two_stores_blocked_by_%',pg_blocking_pids(pid); end if;
    busy:=dblink_is_busy('cx157_s2'); exit when busy=0; perform pg_sleep(0.05);
  end loop;
  if busy<>0 then raise exception 'cx157_two_stores_second_still_waiting'; end if;
  select x into r2 from dblink_get_result('cx157_s2') as t(x jsonb);
  perform * from dblink_get_result('cx157_s2') as t(x jsonb);
  perform dblink_exec('cx157_s1','commit'); perform dblink_exec('cx157_s2','commit');
  perform dblink_disconnect('cx157_s1'); perform dblink_disconnect('cx157_s2');
  if (r1->>'id')=(r2->>'id') or coalesce((r1->>'merged')::boolean,false) or coalesce((r2->>'merged')::boolean,false)
    or (select count(*) from public.store_orders where company_id=c and delivery_date=d and status='submitted')<>2
    then raise exception 'cx157_two_stores_result_%_%',r1,r2; end if;
  if public.zz_t157_rules_fp(c)<>fp then raise exception 'cx157_two_stores_rule_rows_changed'; end if;
end $$;
update public.normalized_customers n set delivery_territory_id=b.delivery_territory_id, delivery_base_address=b.delivery_base_address from zz_t157_terr_backup b where n.id=b.id;

-- (8c) 표시 초기화·우회 불가 부정 시험 (최소금액 block 5,000원 규칙, 전체를 하위 트랜잭션에서 실행 후 되돌림)
create function public.zz_t157_flags() returns text language sql as $f$
  select coalesce(current_setting('cx157.active', true),'') || '/' || coalesce(current_setting('cx157.final_total_check', true),'') $f$;
-- 문장을 실행해 반드시 실패해야 하고, 실패 문구를 돌려준다(하위 트랜잭션이라 실패한 호출 안의 표시도 되돌아간다).
create function public.zz_t157_fail(p_sql text) returns text language plpgsql as $f$
begin
  begin execute p_sql; exception when others then return sqlerrm; end;
  raise exception 'cx157_accepted_unexpectedly: %', p_sql;
end $f$;
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; cust constant uuid:='20000000-0000-4000-8000-000000000001';
  a constant uuid:='30000000-0000-4000-8000-000000000001'; ou constant uuid:='50000000-0000-4000-8000-000000000001'; om constant uuid:='40000000-0000-4000-8000-000000000001';
  su constant uuid:='50000000-0000-4000-8000-000000000002';
  p1 constant uuid:='60000000-0000-4000-8000-000000000001'; p2 constant uuid:='60000000-0000-4000-8000-0000000000a2'; unk constant uuid:='60000000-0000-4000-8000-0000000000ff';
  d constant date:='2099-03-02'; d2 constant date:='2099-03-09';
  o uuid; rev int; total bigint; pre text; msg text; req jsonb; extra jsonb;
  lines_unknown text:=jsonb_build_array(jsonb_build_object('productId',unk,'quantity',1))::text;
  lines_small text:=jsonb_build_array(jsonb_build_object('productId',p2,'quantity',1))::text;
  lines_small_x text:=jsonb_build_array(jsonb_build_object('productId',p2,'quantity',1,'final_total_check','1','active','1','cx157.final_total_check','1'))::text;
  q text; qs text[];
begin
  begin
    insert into public.store_order_customer_rules(company_id,customer_id,minimum_amount,minimum_policy) values(c,cust,5000,'block')
      on conflict(company_id,customer_id) do update set minimum_amount=5000,minimum_policy='block';
    pre:=public.zz_t157_flags();
    if position('1' in pre)>0 then raise exception 'cx157_flags_dirty_at_start_%',pre; end if;
    -- 최소금액을 넘는 열린 주문(기준선)
    o:=(public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',10)),gen_random_uuid(),null,null,'',a,ou)->>'id')::uuid;
    select revision,known_total into rev,total from public.store_orders where id=o;
    if total<5000 then raise exception 'cx157_flag_fixture_total_%',total; end if;
    pre:=public.zz_t157_flags();   -- 성공한 호출 뒤의 값('0/0'): 이후 실패한 호출은 이 값으로 되돌아가야 한다
    if position('1' in pre)>0 then raise exception 'cx157_flags_on_after_success_%',pre; end if;

    -- 안쪽이 스스로 실패(알 수 없는 품목): 새 주문·합치기(표시 켠 뒤)·수정·카탈로그 중첩 입구 모두 표시가 남지 않는다
    qs:=array[
      format('select public.place_store_account_order(%L::uuid,%L::date,%L::jsonb,%L::uuid,null,null,%L,%L::uuid,%L::uuid)',c,d2,lines_unknown,gen_random_uuid(),'',a,su),
      format('select public.place_store_account_order(%L::uuid,%L::date,%L::jsonb,%L::uuid,null,null,%L,%L::uuid,%L::uuid)',c,d,lines_unknown,gen_random_uuid(),'',a,su),
      format('select public.place_store_account_order(%L::uuid,%L::date,%L::jsonb,%L::uuid,%L::uuid,%s,%L,%L::uuid,%L::uuid)',c,d,lines_unknown,gen_random_uuid(),o,rev,'',a,su),
      format('select public.place_store_catalog_member_order_v1(%L,%L::date,%L::jsonb,%L::uuid,null,null,%L,%L::uuid,%L::uuid,%L::uuid)',repeat('c',64),d,lines_unknown,gen_random_uuid(),'',a,om,ou)];
    foreach q in array qs loop
      perform public.zz_t157_fail(q);
      if public.zz_t157_flags()<>pre then raise exception 'cx157_flags_leaked_after_inner_failure_%_%',public.zz_t157_flags(),left(q,60); end if;
    end loop;
    if (select revision from public.store_orders where id=o)<>rev or (select known_total from public.store_orders where id=o)<>total
      or exists(select 1 from public.store_orders where company_id=c and customer_id=cust and delivery_date=d2)
      then raise exception 'cx157_inner_failure_changed_data'; end if;
    -- 같은 연결에서 곧바로 새 주문: 최소금액 block이 그대로 적용된다
    msg:=public.zz_t157_fail(format('select public.place_store_account_order(%L::uuid,%L::date,%L::jsonb,%L::uuid,null,null,%L,%L::uuid,%L::uuid)',c,d2,lines_small,gen_random_uuid(),'',a,su));
    if msg<>'Minimum order not met' then raise exception 'cx157_min_not_applied_after_failure_%',msg; end if;
    -- 성공한 합치기 뒤에도 표시가 켜진 채 남지 않는다
    perform public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p2,'quantity',1)),gen_random_uuid(),null,null,'',a,su);
    if position('1' in public.zz_t157_flags())>0 then raise exception 'cx157_flags_leaked_after_success_%',public.zz_t157_flags(); end if;
    msg:=public.zz_t157_fail(format('select public.place_store_account_order(%L::uuid,%L::date,%L::jsonb,%L::uuid,null,null,%L,%L::uuid,%L::uuid)',c,d2,lines_small,gen_random_uuid(),'',a,su));
    if msg<>'Minimum order not met' then raise exception 'cx157_min_not_applied_after_success_%',msg; end if;

    -- RPC 우회 불가: 요청·줄에 표시 이름의 키를 넣어도 최소금액 미달은 거부된다
    select revision into rev from public.store_orders where id=o;
    extra:=jsonb_build_object('final_total_check','1','active','1','cx157.final_total_check','1','cx157.active','1','p_final_total_check',true);
    req:=jsonb_build_object('p_company',c,'p_delivery_date',d2,'p_lines',lines_small_x::jsonb,'p_idempotency_key',gen_random_uuid(),'p_order_id',null,
      'p_expected_revision',null,'p_memo','','p_store_account_id',a,'p_auth_user_id',su) || extra;
    msg:=public.zz_t157_fail(format('select public.place_store_order_core_v2(%L,%L::jsonb)','place_store_account_order',req::text));
    if msg<>'Minimum order not met' then raise exception 'cx157_bypass_new_core_%',msg; end if;
    req:=req || jsonb_build_object('p_delivery_date',d,'p_order_id',o,'p_expected_revision',rev,'p_idempotency_key',gen_random_uuid());
    msg:=public.zz_t157_fail(format('select public.place_store_order_core_v2(%L,%L::jsonb)','place_store_account_order',req::text));
    if msg<>'Minimum order not met' then raise exception 'cx157_bypass_edit_core_%',msg; end if;
    msg:=public.zz_t157_fail(format('select public.place_store_account_order(%L::uuid,%L::date,%L::jsonb,%L::uuid,null,null,%L,%L::uuid,%L::uuid)',c,d2,lines_small_x,gen_random_uuid(),'',a,su));
    if msg<>'Minimum order not met' then raise exception 'cx157_bypass_new_rpc_%',msg; end if;
    msg:=public.zz_t157_fail(format('select public.place_store_account_order(%L::uuid,%L::date,%L::jsonb,%L::uuid,%L::uuid,%s,%L,%L::uuid,%L::uuid)',c,d,lines_small_x,gen_random_uuid(),o,rev,'',a,su));
    if msg<>'Minimum order not met' then raise exception 'cx157_bypass_edit_rpc_%',msg; end if;
    if exists(select 1 from public.store_orders where company_id=c and customer_id=cust and delivery_date=d2)
      or (select revision from public.store_orders where id=o)<>rev then raise exception 'cx157_bypass_changed_data'; end if;
    raise exception 'cx157_rb';
  exception when raise_exception then if sqlerrm<>'cx157_rb' then raise; end if; end;
end $$;

-- (8d) CX-157b 마감 뒤 고객사 직접 추가(같은 DB에서 적용·시험·down까지)
\ir store-order-customer-add-cx157b.pg17.test.sql

-- (8e) R23-b 배송지 스냅샷(같은 DB·실제 엔진에서 적용·시험·백필·down까지)
\ir store-delivery-snapshot-r23b.pg17.test.sql
-- (8f) N2 고객사 수동 배송 완료(CX-157b 위에서 적용·시험·down)
\ir store-order-manual-complete-n2.pg17.test.sql
-- (8g) CX-163 MAJU 관리자 테스트 주문 삭제
\ir store-order-admin-delete-cx163.pg17.test.sql
-- (8h) CX-164 기사 배송 완료(CX-157b·N2 를 다시 적용한 위에서 적용·시험·down)
\ir store-order-driver-complete-cx164.pg17.test.sql
-- (8i) N3 회사 새 주문 알림과 웹 푸시 큐를 같은 DB 사건으로 통일
\ir store-order-company-notification-n3.pg17.test.sql
-- (8j) N3b 매장 추가·수정·재접수 주문 알림(N3 시험과 같은 준비 상태)
\ir store-order-change-notification-n3b.pg17.test.sql
-- (8k) CC29-05 매장 품목 요청사항 저장
\ir store-line-requests-cc29-05.pg17.test.sql
-- (8l) CC29-06 매장 공용 장바구니 v2
\ir store-shared-cart-cc29-06.pg17.test.sql

-- (9) 권한과 down 가드
do $$ begin
  if has_function_privilege('anon','public.place_store_order_core_v2(text,jsonb)','execute')
    or has_function_privilege('authenticated','public.place_store_order_core_v2(text,jsonb)','execute')
    or not has_function_privilege('service_role','public.place_store_order_core_v2(text,jsonb)','execute')
    or has_function_privilege('service_role','public.cx157_place_store_order_core_v2_inner(text,jsonb)','execute')
    or has_function_privilege('service_role','public.cx157_order_lock_reason(uuid,uuid,text)','execute')
    or has_function_privilege('authenticated','public.store_open_order_state_v1(uuid,uuid,uuid,date)','execute')
    or not has_function_privilege('service_role','public.store_open_order_state_v1(uuid,uuid,uuid,date)','execute')
    or exists(select 1 from pg_proc where proname like 'cx157%' and proname not like 'cx157_t_%' and pronamespace='public'::regnamespace and (has_function_privilege('anon',oid,'execute') or has_function_privilege('authenticated',oid,'execute')))
  then raise exception 'cx157_acl'; end if;
end $$;
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/2026-11-29-CX-157-one-order-per-store-day.down.sql
\set ON_ERROR_STOP on
do $$ begin
  if to_regprocedure('public.cx157_place_store_order_core_v2_inner(text,jsonb)') is null then raise exception 'cx157_down_ran_with_history'; end if;
end $$;
-- 폐기 확인을 명시했을 때만 down 실행, 그 뒤 원래 엔진·CX-75/117 복원
set cx157.discard_history_confirmed = 'yes';
\ir ../../docs/sql-drafts/2026-11-29-CX-157-one-order-per-store-day.down.sql
reset cx157.discard_history_confirmed;
do $$ begin
  if to_regprocedure('public.cx157_place_store_order_core_v2_inner(text,jsonb)') is not null
    or to_regclass('public.store_order_request_results') is not null
    or exists(select 1 from information_schema.columns where table_name='store_orders' and column_name in ('open_slot','needs_reconfirm'))
  then raise exception 'cx157_down_incomplete'; end if;
end $$;
update public.store_order_settings set unified_order_core_enabled=false;
\ir ../../docs/sql-drafts/2026-11-22-CX-117-product-order-cutoff.down.sql
\ir ../../docs/sql-drafts/2026-11-18-CX-75-common-order-core.down.sql
select 'cx157_one_order_per_store_day_pg17_pass';
