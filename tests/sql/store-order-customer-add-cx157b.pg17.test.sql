\set ON_ERROR_STOP on
-- CX-157b: 마감 뒤 고객사 직접 품목 추가. store-order-one-per-day-cx157 시험 안에서 \ir 로 실행된다(CX-157 SQL이 적용된 같은 일회용 DB).
do $$ begin
  if current_database()<>'store_member_order_test' or current_setting('server_version_num')::int/10000<>17
    then raise exception 'cx157b_disposable_pg17_required'; end if;
end $$;
-- 이 시험 DB에는 운영의 감사 로그 표가 없어 같은 모양의 합성 표를 둔다.
create table if not exists public.admin_audit_logs(id uuid primary key default gen_random_uuid(), actor_user_id uuid, company_id uuid, action text not null,
  target_type text, target_id uuid, metadata jsonb not null default '{}', created_at timestamptz not null default now());
grant select, insert on public.admin_audit_logs to service_role;
\ir ../../docs/sql-drafts/2026-11-30-CX-157b-customer-add-lines.sql
do $$ begin
  if has_function_privilege('anon','public.customer_add_store_order_lines_v1(uuid,uuid,integer,jsonb,uuid,uuid,text)','execute')
    or has_function_privilege('authenticated','public.customer_add_store_order_lines_v1(uuid,uuid,integer,jsonb,uuid,uuid,text)','execute')
    or not has_function_privilege('service_role','public.customer_add_store_order_lines_v1(uuid,uuid,integer,jsonb,uuid,uuid,text)','execute')
  then raise exception 'cx157b_acl'; end if;
end $$;
create function public.zz_t157b_fail(p_sql text) returns text language plpgsql as $f$
begin
  begin execute p_sql; exception when others then return sqlerrm; end;
  raise exception 'cx157b_accepted_unexpectedly: %', p_sql;
end $f$;
create function public.zz_t157b_add(p_order uuid, p_rev int, p_lines jsonb, p_key uuid default gen_random_uuid()) returns jsonb language sql as $f$
  select public.customer_add_store_order_lines_v1('00000000-0000-4000-8000-000000000001',p_order,p_rev,p_lines,p_key,'50000000-0000-4000-8000-000000000002','합성 유통사') $f$;
create function public.zz_t157b_new_order(p_date date) returns uuid language sql as $f$
  select (public.place_store_account_order('00000000-0000-4000-8000-000000000001',p_date,
    jsonb_build_array(jsonb_build_object('productId','60000000-0000-4000-8000-000000000001','quantity',2)),gen_random_uuid(),null,null,'',
    '30000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001')->>'id')::uuid $f$;

-- (1) 마감 뒤: 매장은 막히고(order_locked_cutoff) 유통사는 추가된다. 단가 보존·수량 합산·새 줄 현재가·이력·감사·멱등
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; u constant uuid:='50000000-0000-4000-8000-000000000002';
  p1 constant uuid:='60000000-0000-4000-8000-000000000001'; p2 constant uuid:='60000000-0000-4000-8000-0000000000a2';
  d constant date:='2099-04-06'; d2 date; o uuid; rev int; r jsonb; r2 jsonb; k uuid:=gen_random_uuid(); lines jsonb; n_ledger int; up1 bigint;
begin
  begin
    o:=public.zz_t157b_new_order(d);
    select revision into rev from public.store_orders where id=o;
    select unit_price into up1 from public.store_order_lines where order_id=o and product_id=p1;
    update public.pricing_items set price=up1+777 where company_id=c and product_id=p1;   -- 지금 가격은 다르다
    d2:=(clock_timestamp() at time zone 'Asia/Seoul')::date+1;   -- 내일 배송 + 1일 전 00:00 마감 = 이미 마감
    update public.store_orders set delivery_date=d2 where id=o;
    update public.store_order_settings set cutoff_days_before=1,cutoff_time='00:00' where company_id=c;
    update public.store_order_customer_rules set cutoff_days_before=1,cutoff_time='00:00' where company_id=c;
    update public.store_order_territory_rules set cutoff_days_before=1,cutoff_time='00:00' where company_id=c;
    if public.zz_t157b_fail(format('select public.place_store_account_order(%L::uuid,%L::date,%L::jsonb,%L::uuid,null,null,%L,%L::uuid,%L::uuid)',
      c,d2,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1))::text,gen_random_uuid(),'','30000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001'))
      not in ('order_locked_cutoff','Delivery date unavailable') then raise exception 'cx157b_store_not_blocked'; end if;
    lines:=jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1),jsonb_build_object('productId',p2,'quantity',3));
    r:=public.zz_t157b_add(o,rev,lines,k);
    select count(*) into n_ledger from public.store_order_request_results where scope='customer_add';
    if (r->>'revision')::int<>rev+1 or (r->>'previousLineCount')::int<>1 or (r->>'lineCount')::int<>2 or (r->>'reopened')::boolean
      or (select quantity from public.store_order_lines where order_id=o and product_id=p1)<>3
      or (select unit_price from public.store_order_lines where order_id=o and product_id=p1)<>up1
      or (select unit_price from public.store_order_lines where order_id=o and product_id=p2)<>800
      or (select added_by_user_id from public.store_order_lines where order_id=o and product_id=p2)<>u
      or (select known_total from public.store_orders where id=o)<>(select sum(supply_amount+tax_amount) from public.store_order_lines where order_id=o)
      or (select count(*) from public.store_order_change_events where order_id=o and kind='customer_added' and detail->>'actorName'='합성 유통사')<>1
      or (select count(*) from public.admin_audit_logs where action='customer_store_order_lines_added' and target_id=o)<>1
      then raise exception 'cx157b_add_result_%',r; end if;
    -- 같은 키 재시도: 같은 결과·더해지지 않음·기록 1건, 다른 내용은 충돌
    r2:=public.zz_t157b_add(o,rev,lines,k);
    if r2<>r or (select quantity from public.store_order_lines where order_id=o and product_id=p1)<>3
      or (select count(*) from public.store_order_request_results where scope='customer_add')<>n_ledger then raise exception 'cx157b_replay_%_%',r,r2; end if;
    if public.zz_t157b_fail(format('select public.zz_t157b_add(%L::uuid,%s,%L::jsonb,%L::uuid)',o,rev,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',9))::text,k))
      <>'order_add_idempotency_conflict' then raise exception 'cx157b_conflict_missed'; end if;
    -- 낡은 revision, 잘못된 입력, 없는 품목
    if public.zz_t157b_fail(format('select public.zz_t157b_add(%L::uuid,%s,%L::jsonb)',o,rev,lines::text))<>'order_revision_conflict' then raise exception 'cx157b_stale_missed'; end if;
    select revision into rev from public.store_orders where id=o;
    if public.zz_t157b_fail(format('select public.zz_t157b_add(%L::uuid,%s,%L::jsonb)',o,rev,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',0))::text))<>'order_add_invalid_request'
      or public.zz_t157b_fail(format('select public.zz_t157b_add(%L::uuid,%s,%L::jsonb)',o,rev,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1),jsonb_build_object('productId',p1,'quantity',1))::text))<>'order_add_invalid_request'
      or public.zz_t157b_fail(format('select public.zz_t157b_add(%L::uuid,%s,%L::jsonb)',o,rev,'[]'))<>'order_add_invalid_request'
      or public.zz_t157b_fail(format('select public.zz_t157b_add(%L::uuid,%s,%L::jsonb)',o,rev,jsonb_build_array(jsonb_build_object('productId','60000000-0000-4000-8000-0000000000ff','quantity',1))::text))<>'Product unavailable'
      then raise exception 'cx157b_invalid_inputs'; end if;
    -- 회사 설정이 blocked 이면 거부
    update public.store_order_settings set late_add_policy='blocked' where company_id=c;
    if public.zz_t157b_fail(format('select public.zz_t157b_add(%L::uuid,%s,%L::jsonb)',o,rev,lines::text))<>'order_add_blocked' then raise exception 'cx157b_blocked_missed'; end if;
    raise exception 'cx157b_rb';
  exception when raise_exception then if sqlerrm<>'cx157b_rb' then raise; end if; end;
end $$;

-- (2) 확인(received) 주문: 접수 대기로 되돌리고 재확인 표시. 전표 확정·휴무·지난 배송일·다른 열린 주문은 거부
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; p2 constant uuid:='60000000-0000-4000-8000-0000000000a2';
  d constant date:='2099-04-06'; o uuid; o2 uuid; rev int; r jsonb; lines jsonb:=jsonb_build_array(jsonb_build_object('productId','60000000-0000-4000-8000-0000000000a2','quantity',1));
begin
  begin
    o:=public.zz_t157b_new_order(d);
    update public.store_orders set status='received' where id=o;
    select revision into rev from public.store_orders where id=o;
    r:=public.zz_t157b_add(o,rev,lines);
    if (r->>'status')<>'submitted' or not (r->>'reopened')::boolean or not (select needs_reconfirm from public.store_orders where id=o)
      then raise exception 'cx157b_reopen_%',r; end if;
    raise exception 'cx157b_rb';
  exception when raise_exception then if sqlerrm<>'cx157b_rb' then raise; end if; end;
  begin   -- 확정 전표
    o:=public.zz_t157b_new_order(d); select revision into rev from public.store_orders where id=o;
    insert into public.business_documents(company_id,document_type,document_number,status,partner_name_snapshot,source_type,source_id,source_key,created_by_name,customer_id)
      values(c,'sale','CX157B-T1','confirmed','cx157b','order',o,'order:'||o,'cx157b','20000000-0000-4000-8000-000000000001');
    if public.zz_t157b_fail(format('select public.zz_t157b_add(%L::uuid,%s,%L::jsonb)',o,rev,lines::text))<>'order_locked_document_confirmed' then raise exception 'cx157b_doc_missed'; end if;
    raise exception 'cx157b_rb';
  exception when raise_exception then if sqlerrm<>'cx157b_rb' then raise; end if; end;
  begin   -- 휴무일
    o:=public.zz_t157b_new_order(d); select revision into rev from public.store_orders where id=o;
    insert into public.store_order_holidays(company_id,kind,holiday_date,label) values(c,'date',d,'cx157b');
    if public.zz_t157b_fail(format('select public.zz_t157b_add(%L::uuid,%s,%L::jsonb)',o,rev,lines::text))<>'order_locked_delivery_day' then raise exception 'cx157b_holiday_missed'; end if;
    raise exception 'cx157b_rb';
  exception when raise_exception then if sqlerrm<>'cx157b_rb' then raise; end if; end;
  begin   -- 지난 배송일·취소 주문
    o:=public.zz_t157b_new_order(d); select revision into rev from public.store_orders where id=o;
    update public.store_orders set delivery_date=(clock_timestamp() at time zone 'Asia/Seoul')::date-1 where id=o;
    if public.zz_t157b_fail(format('select public.zz_t157b_add(%L::uuid,%s,%L::jsonb)',o,rev,lines::text))<>'order_add_past_delivery' then raise exception 'cx157b_past_missed'; end if;
    update public.store_orders set delivery_date=d, status='cancelled' where id=o;
    if public.zz_t157b_fail(format('select public.zz_t157b_add(%L::uuid,%s,%L::jsonb)',o,rev,lines::text))<>'order_locked_status' then raise exception 'cx157b_cancelled_missed'; end if;
    raise exception 'cx157b_rb';
  exception when raise_exception then if sqlerrm<>'cx157b_rb' then raise; end if; end;
  begin   -- 같은 날 접수 대기 주문이 따로 있으면 확인 주문을 되돌릴 수 없다
    o:=public.zz_t157b_new_order(d); update public.store_orders set status='cancelled' where id=o;
    o2:=public.zz_t157b_new_order(d);
    update public.store_orders set status='received' where id=o; select revision into rev from public.store_orders where id=o;
    if public.zz_t157b_fail(format('select public.zz_t157b_add(%L::uuid,%s,%L::jsonb)',o,rev,lines::text))<>'open_order_exists' then raise exception 'cx157b_open_exists_missed'; end if;
    raise exception 'cx157b_rb';
  exception when raise_exception then if sqlerrm<>'cx157b_rb' then raise; end if; end;
end $$;

-- (2b) 마감과 휴무·배송 불가 요일·확정 전표가 겹쳐도 거부(마감만일 때만 허용): 거부 때 주문·줄·이력·멱등 기록·감사 모두 불변
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; cust constant uuid:='20000000-0000-4000-8000-000000000001';
  lines jsonb:=jsonb_build_array(jsonb_build_object('productId','60000000-0000-4000-8000-0000000000a2','quantity',1));
  kind text; o uuid; rev int; d2 date; dow smallint; n_lines int; n_ev int; n_led int; n_aud int; msg text; want text;
begin
  foreach kind in array array['weekly','fixed','date','weekday','document'] loop
    begin
      o:=public.zz_t157b_new_order('2099-04-20');
      d2:=(clock_timestamp() at time zone 'Asia/Seoul')::date+1; dow:=extract(dow from d2)::smallint;
      update public.store_orders set delivery_date=d2 where id=o;
      update public.store_order_settings set cutoff_days_before=1,cutoff_time='00:00' where company_id=c;
      update public.store_order_customer_rules set cutoff_days_before=1,cutoff_time='00:00' where company_id=c;
      update public.store_order_territory_rules set cutoff_days_before=1,cutoff_time='00:00' where company_id=c;
      if not public.cx157_cutoff_passed(c,cust,d2) then raise exception 'cx157b_overlap_cutoff_not_passed'; end if;
      want:='order_locked_delivery_day';
      if kind='weekly' then insert into public.store_order_holidays(company_id,kind,weekday,label) values(c,'weekly',dow,'cx157b');
      elsif kind='fixed' then insert into public.store_order_holidays(company_id,kind,month,day,label) values(c,'fixed',extract(month from d2)::smallint,extract(day from d2)::smallint,'cx157b');
      elsif kind='date' then insert into public.store_order_holidays(company_id,kind,holiday_date,label) values(c,'date',d2,'cx157b');
      elsif kind='weekday' then
        update public.store_order_territory_rules set delivery_weekdays=array_remove(delivery_weekdays,dow) where company_id=c;
        update public.store_order_customer_rules set delivery_weekdays=array_remove(delivery_weekdays,dow) where company_id=c and delivery_weekdays is not null;
      else
        insert into public.business_documents(company_id,document_type,document_number,status,partner_name_snapshot,source_type,source_id,source_key,created_by_name,customer_id)
          values(c,'sale','CX157B-T2','confirmed','cx157b','order',o,'order:'||o,'cx157b',cust);
        want:='order_locked_document_confirmed';
      end if;
      if kind<>'document' and public.cx157_delivery_day_ok(c,cust,d2) then raise exception 'cx157b_overlap_day_still_ok_%',kind; end if;
      select revision into rev from public.store_orders where id=o;
      select count(*) into n_lines from public.store_order_lines where order_id=o;
      select count(*) into n_ev from public.store_order_change_events where order_id=o;
      select count(*) into n_led from public.store_order_request_results where order_id=o;
      select count(*) into n_aud from public.admin_audit_logs where target_id=o;
      msg:=public.zz_t157b_fail(format('select public.zz_t157b_add(%L::uuid,%s,%L::jsonb)',o,rev,lines::text));
      if msg<>want then raise exception 'cx157b_overlap_%_got_%',kind,msg; end if;
      if (select revision from public.store_orders where id=o)<>rev or (select count(*) from public.store_order_lines where order_id=o)<>n_lines
        or (select count(*) from public.store_order_change_events where order_id=o)<>n_ev or (select count(*) from public.store_order_request_results where order_id=o)<>n_led
        or (select count(*) from public.admin_audit_logs where target_id=o)<>n_aud then raise exception 'cx157b_overlap_changed_data_%',kind; end if;
      raise exception 'cx157b_rb';
    exception when raise_exception then if sqlerrm<>'cx157b_rb' then raise; end if; end;
  end loop;
end $$;

-- (3) 매장 합치기와 유통사 추가가 동시에: 교착 없이 직렬화, 합계가 서로 덮이지 않는다 (실제 연결 2개)
select public.zz_t157b_new_order('2099-04-13');
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a constant uuid:='30000000-0000-4000-8000-000000000001'; ou constant uuid:='50000000-0000-4000-8000-000000000001';
  p1 constant uuid:='60000000-0000-4000-8000-000000000001'; p2 constant uuid:='60000000-0000-4000-8000-0000000000a2';
  d constant date:='2099-04-13'; o uuid; rev int; pid int; i int; waiting boolean:=false; res jsonb; q1 numeric; q2 numeric;
begin
  select id,revision into o,rev from public.store_orders where company_id=c and delivery_date=d and status='submitted';
  perform dblink_connect('cx157b_1','dbname='||current_database()); perform dblink_connect('cx157b_2','dbname='||current_database());
  perform dblink_exec('cx157b_1','begin');
  perform * from dblink('cx157b_1',format('select public.customer_add_store_order_lines_v1(%L::uuid,%L::uuid,%s,%L::jsonb,%L::uuid,%L::uuid,%L)',
    c,o,rev,jsonb_build_array(jsonb_build_object('productId',p2,'quantity',2))::text,gen_random_uuid(),'50000000-0000-4000-8000-000000000002','합성 유통사')) as t(x jsonb);
  select x into pid from dblink('cx157b_2','select pg_backend_pid()') as t(x int);
  perform dblink_send_query('cx157b_2',format('select public.place_store_account_order(%L::uuid,%L::date,%L::jsonb,%L::uuid,null,null,%L,%L::uuid,%L::uuid)',
    c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1))::text,gen_random_uuid(),'',a,ou));
  for i in 1..100 loop select cardinality(pg_blocking_pids(pid))>0 into waiting; exit when waiting; perform pg_sleep(0.05); end loop;
  if not waiting then raise exception 'cx157b_store_did_not_wait_for_customer_add'; end if;
  perform dblink_exec('cx157b_1','commit');
  select x into res from dblink_get_result('cx157b_2') as t(x jsonb);
  perform * from dblink_get_result('cx157b_2') as t(x jsonb);
  perform dblink_disconnect('cx157b_1'); perform dblink_disconnect('cx157b_2');
  select quantity into q1 from public.store_order_lines where order_id=o and product_id=p1;
  select quantity into q2 from public.store_order_lines where order_id=o and product_id=p2;
  if (res->>'id')::uuid<>o or q1<>3 or q2<>2
    or (select count(*) from public.store_orders where company_id=c and delivery_date=d and status='submitted')<>1
    or (select revision from public.store_orders where id=o)<>rev+2
    or (select known_total from public.store_orders where id=o)<>(select sum(supply_amount+tax_amount) from public.store_order_lines where order_id=o)
    then raise exception 'cx157b_concurrent_%_%_%',res,q1,q2; end if;
  -- 매장 합치기가 먼저 커밋된 뒤 낡은 revision 으로 추가하면 거부
  if public.zz_t157b_fail(format('select public.zz_t157b_add(%L::uuid,%s,%L::jsonb)',o,rev,jsonb_build_array(jsonb_build_object('productId',p2,'quantity',1))::text))<>'order_revision_conflict'
    then raise exception 'cx157b_stale_after_merge_missed'; end if;
end $$;
update public.store_orders set status='cancelled' where company_id='00000000-0000-4000-8000-000000000001' and delivery_date='2099-04-13' and status='submitted';

-- (4) down: 이력이 있으면 거부, 폐기 확인 때만 실행 (CX-157 down보다 먼저)
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/2026-11-30-CX-157b-customer-add-lines.down.sql
\set ON_ERROR_STOP on
do $$ begin
  if to_regprocedure('public.customer_add_store_order_lines_v1(uuid,uuid,integer,jsonb,uuid,uuid,text)') is null then raise exception 'cx157b_down_ran_with_history'; end if;
end $$;
set cx157.discard_history_confirmed = 'yes';
\ir ../../docs/sql-drafts/2026-11-30-CX-157b-customer-add-lines.down.sql
reset cx157.discard_history_confirmed;
do $$ begin
  if to_regprocedure('public.customer_add_store_order_lines_v1(uuid,uuid,integer,jsonb,uuid,uuid,text)') is not null
    or exists(select 1 from public.store_order_change_events where kind='customer_added') then raise exception 'cx157b_down_incomplete'; end if;
end $$;
