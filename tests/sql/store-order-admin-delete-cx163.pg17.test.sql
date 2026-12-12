\set ON_ERROR_STOP on
-- CX-163: MAJU 관리자 테스트 주문 삭제. store-order-one-per-day-cx157 시험 안에서 \ir 로 실행된다(실제 주문 엔진).
do $$ begin
  if current_database()<>'store_member_order_test' or current_setting('server_version_num')::int/10000<>17 then raise exception 'cx163_disposable_pg17_required'; end if;
end $$;
create table if not exists public.admin_audit_logs(id uuid primary key default gen_random_uuid(), actor_user_id uuid, company_id uuid, action text not null,
  target_type text, target_id uuid, metadata jsonb not null default '{}', created_at timestamptz not null default now());
grant select, insert on public.admin_audit_logs to service_role;
\ir ../../docs/sql-drafts/2026-12-01-CX-163-admin-delete-test-order.sql

-- UUID만 제외하고 개인정보 검사를 유지한다. 알 수 없는 전화/주소 필드는 허용하지 않는다.
create function pg_temp.cx163_private_audit(m jsonb) returns boolean language sql as $audit$
  select coalesce(m #>> '{deleted,orderId}', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or exists(select 1 from jsonb_object_keys(m) k where k not in ('reason','adminName','deleted','irreversible'))
    or exists(select 1 from jsonb_object_keys(m->'deleted') k
      where k not in ('orderId','customerName','deliveryDate','status','knownTotal','lineCount','revision','lines'))
    or (m #- '{deleted,orderId}')::text ~ '[0-9]{2,3}-[0-9]{3,4}-[0-9]{4}'
$audit$;

do $audit_regression$
declare
  m jsonb := '{"reason":"합성 삭제","adminName":"합성 관리자","deleted":{"orderId":"12345678-1234-4000-8000-123456789012","customerName":"합성 매장","deliveryDate":"2099-07-03","status":"submitted","knownTotal":1000,"lineCount":1,"revision":1,"lines":["합성 상품"]},"irreversible":true}';
begin
  -- 구 정규식이 UUID 안의 000-8000-1234를 전화번호로 오탐하는 결정적 재현.
  if m::text !~ '[0-9]{2,3}-[0-9]{3,4}-[0-9]{4}' or pg_temp.cx163_private_audit(m)
    then raise exception 'cx163_valid_uuid_rejected'; end if;
  if not pg_temp.cx163_private_audit(jsonb_set(m,'{reason}','"합성 전화 010-1234-5678"'))
    or not pg_temp.cx163_private_audit(jsonb_set(m,'{deleted,customerName}','"02-123-4567"'))
    or not pg_temp.cx163_private_audit(jsonb_set(m,'{deleted,orderId}','"010-1234-5678"'))
    or not pg_temp.cx163_private_audit(m || '{"phone":"010-1234-5678"}')
    or not pg_temp.cx163_private_audit(m || '{"address":"합성로 123 합성동"}')
    or not pg_temp.cx163_private_audit(jsonb_set(m,'{deleted,address}','"합성로 123 합성동"'))
    then raise exception 'cx163_private_audit_accepted'; end if;
end $audit_regression$;

create function public.zz_cx163_fail(p_sql text) returns text language plpgsql as $f$
begin
  begin execute p_sql; exception when others then return sqlerrm; end;
  raise exception 'cx163_accepted_unexpectedly: %', p_sql;
end $f$;
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a constant uuid:='30000000-0000-4000-8000-000000000001'; ou constant uuid:='50000000-0000-4000-8000-000000000001';
  adm constant uuid:='50000000-0000-4000-8000-000000000002'; p1 constant uuid:='60000000-0000-4000-8000-000000000001';
  o uuid; o2 uuid; r jsonb; n int; fq text:='select public.admin_delete_test_store_order_v1(%L::uuid,%L::uuid,%L,%L::uuid,%L)';
begin
  o:=(public.place_store_account_order(c,'2099-07-01',jsonb_build_array(jsonb_build_object('productId',p1,'quantity',2)),gen_random_uuid(),null,null,'',a,ou)->>'id')::uuid;
  perform public.place_store_account_order(c,'2099-07-01',jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1)),gen_random_uuid(),null,null,'',a,ou);   -- 합치기 → 이력·멱등 기록이 생긴다
  insert into public.business_documents(company_id,document_type,document_number,status,partner_name_snapshot,source_type,source_id,source_key,created_by_name,customer_id)
    values(c,'sale','CX163-D1','confirmed','cx163','order',o,'order:'||o,'cx163','20000000-0000-4000-8000-000000000001');
  if (select count(*) from public.store_order_change_events where order_id=o)=0 or not exists(select 1 from public.store_order_lines where order_id=o) then raise exception 'cx163_fixture'; end if;
  -- 입력·존재 검증
  if public.zz_cx163_fail(format(fq,c,o,'a',adm,'관리자'))<>'order_delete_invalid_request' then raise exception 'cx163_short_reason'; end if;
  if public.zz_cx163_fail(format(fq,c,gen_random_uuid(),'테스트 주문',adm,'관리자'))<>'order_delete_not_found' then raise exception 'cx163_not_found'; end if;
  -- 배송 중·확정 전표는 거부(주문·줄 그대로)
  update public.store_orders set status='in_delivery' where id=o;
  if public.zz_cx163_fail(format(fq,c,o,'테스트 주문',adm,'관리자'))<>'order_delete_blocked_in_delivery' then raise exception 'cx163_in_delivery'; end if;
  update public.store_orders set status='received' where id=o;
  if public.zz_cx163_fail(format(fq,c,o,'테스트 주문',adm,'관리자'))<>'order_delete_blocked_document' then raise exception 'cx163_document'; end if;
  if not exists(select 1 from public.store_orders where id=o) or not exists(select 1 from public.store_order_lines where order_id=o) then raise exception 'cx163_blocked_changed_data'; end if;
  -- 정상: draft 전표만 붙은 다른 주문 — 관련 행 0, 감사 1(사유·요약, 전화번호 없음)
  o:=(public.place_store_account_order(c,'2099-07-03',jsonb_build_array(jsonb_build_object('productId',p1,'quantity',2)),gen_random_uuid(),null,null,'',a,ou)->>'id')::uuid;
  perform public.place_store_account_order(c,'2099-07-03',jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1)),gen_random_uuid(),null,null,'',a,ou);
  insert into public.business_documents(company_id,document_type,document_number,status,partner_name_snapshot,source_type,source_id,source_key,created_by_name,customer_id)
    values(c,'sale','CX163-D2','draft','cx163','order',o,'order:'||o,'cx163','20000000-0000-4000-8000-000000000001');
  r:=public.admin_delete_test_store_order_v1(c,o,'홍곱창 11/27 테스트 주문',adm,'합성 관리자');
  select count(*) into n from (
    select 1 from public.store_orders where id=o union all select 1 from public.store_order_lines where order_id=o
    union all select 1 from public.store_order_change_events where order_id=o union all select 1 from public.store_order_request_results where order_id=o
    union all select 1 from public.business_documents where source_key='order:'||o union all select 1 from public.company_notifications where order_id=o) x;
  if n<>0 or not (r->>'deleted')::boolean then raise exception 'cx163_rows_left_%',n; end if;
  if (select count(*) from public.admin_audit_logs where action='admin_test_store_order_deleted' and target_id=o)<>1
    or (select metadata->>'reason' from public.admin_audit_logs where action='admin_test_store_order_deleted' and target_id=o)<>'홍곱창 11/27 테스트 주문'
    or (select pg_temp.cx163_private_audit(metadata) from public.admin_audit_logs where action='admin_test_store_order_deleted' and target_id=o)
    then raise exception 'cx163_audit'; end if;
  -- 1주문 1전표 열린 주문을 지운 뒤 같은 날 새 주문이 정상으로 만들어진다
  o2:=(public.place_store_account_order(c,'2099-07-03',jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1)),gen_random_uuid(),null,null,'',a,ou)->>'id')::uuid;
  if o2=o or (select count(*) from public.store_orders where company_id=c and delivery_date='2099-07-03' and status='submitted')<>1 then raise exception 'cx163_new_order_after_delete'; end if;
  -- 권한
  if has_function_privilege('anon','public.admin_delete_test_store_order_v1(uuid,uuid,text,uuid,text)','execute')
    or has_function_privilege('authenticated','public.admin_delete_test_store_order_v1(uuid,uuid,text,uuid,text)','execute')
    or not has_function_privilege('service_role','public.admin_delete_test_store_order_v1(uuid,uuid,text,uuid,text)','execute') then raise exception 'cx163_acl'; end if;
end $$;
-- 보강(00방 ①~⑤): 시험 DB 에 없는 표는 합성으로 만들고 끝에 지운다.
create temp table zz_cx163_made(name text);
do $$ begin
  if to_regclass('public.company_notifications') is null then
    create table public.company_notifications(id uuid primary key default gen_random_uuid(), company_id uuid not null, order_id uuid); insert into zz_cx163_made values('company_notifications'); end if;
  if to_regclass('public.store_order_requests') is null then
    create table public.store_order_requests(company_id uuid not null, link_id uuid not null, idempotency_key uuid not null,
      order_id uuid not null, request_fingerprint text not null, result jsonb not null); insert into zz_cx163_made values('store_order_requests'); end if;
  if to_regclass('public.delivery_route_stops') is null then
    create table public.delivery_route_stops(id uuid primary key default gen_random_uuid(), company_id uuid not null, order_id uuid references public.store_orders(id) on delete restrict); insert into zz_cx163_made values('delivery_route_stops'); end if;
end $$;
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a constant uuid:='30000000-0000-4000-8000-000000000001'; ou constant uuid:='50000000-0000-4000-8000-000000000001';
  adm constant uuid:='50000000-0000-4000-8000-000000000002'; p1 constant uuid:='60000000-0000-4000-8000-000000000001';
  o uuid; link uuid; fq text:='select public.admin_delete_test_store_order_v1(%L::uuid,%L::uuid,%L,%L::uuid,%L)'; msg text;
begin
  o:=(public.place_store_account_order(c,'2099-07-05',jsonb_build_array(jsonb_build_object('productId',p1,'quantity',2)),gen_random_uuid(),null,null,'',a,ou)->>'id')::uuid;
  insert into public.business_documents(company_id,document_type,document_number,status,partner_name_snapshot,source_type,source_id,source_key,created_by_name,customer_id)
    values(c,'sale','CX163-D3','draft','cx163','order',o,'order:'||o,'cx163','20000000-0000-4000-8000-000000000001');
  insert into public.company_notifications(company_id,order_id,notification_type,idempotency_key) values(c,o,'zz_cx163','zz-'||o);
  select id into strict link from public.storefront_links where company_id=c and customer_id='20000000-0000-4000-8000-000000000001' order by id limit 1;
  insert into public.store_order_requests(company_id,link_id,idempotency_key,order_id,request_fingerprint,result)
    values(c,link,gen_random_uuid(),o,md5(o::text),jsonb_build_object('id',o));
  if not exists(select 1 from public.store_order_requests where order_id=o)
    or not exists(select 1 from public.store_account_order_requests where order_id=o) then raise exception 'cx163_engine_fixture'; end if;
  insert into public.delivery_route_stops(company_id,order_id) values(c,o);
  -- ① 코스 정류장(RESTRICT) 연결 주문 → blocked_linked, 먼저 지운 전표·알림·엔진 요청까지 전부 원복
  if public.zz_cx163_fail(format(fq,c,o,'테스트 주문',adm,'관리자'))<>'order_delete_blocked_linked' then raise exception 'cx163_linked'; end if;
  if not exists(select 1 from public.store_orders where id=o) or not exists(select 1 from public.store_order_lines where order_id=o)
    or not exists(select 1 from public.business_documents where source_key='order:'||o) or not exists(select 1 from public.company_notifications where order_id=o)
    or not exists(select 1 from public.store_order_requests where order_id=o) or not exists(select 1 from public.store_account_order_requests where order_id=o)
    or exists(select 1 from public.admin_audit_logs where target_id=o) then raise exception 'cx163_linked_not_rolled_back'; end if;
  -- ② 다른 회사로 호출하면 거부, 데이터 그대로
  if public.zz_cx163_fail(format(fq,gen_random_uuid(),o,'테스트 주문',adm,'관리자'))<>'order_delete_not_found' or not exists(select 1 from public.store_orders where id=o)
    then raise exception 'cx163_other_company'; end if;
  -- ③ audit 삽입 실패 주입 → 전체 rollback
  delete from public.delivery_route_stops where order_id=o;
  alter table public.admin_audit_logs add constraint zz_cx163_noaudit check(action<>'admin_test_store_order_deleted') not valid;
  msg:=public.zz_cx163_fail(format(fq,c,o,'테스트 주문',adm,'관리자'));
  alter table public.admin_audit_logs drop constraint zz_cx163_noaudit;
  if msg not like '%zz_cx163_noaudit%' or not exists(select 1 from public.store_orders where id=o) or not exists(select 1 from public.store_order_lines where order_id=o)
    or not exists(select 1 from public.business_documents where source_key='order:'||o) or not exists(select 1 from public.company_notifications where order_id=o)
    or not exists(select 1 from public.store_order_requests where order_id=o) or not exists(select 1 from public.store_account_order_requests where order_id=o)
    then raise exception 'cx163_audit_fail_not_rolled_back_%',msg; end if;
  -- ④⑤ 정상 삭제: 엔진 요청 2종(store_account_order_requests NO ACTION 포함)·알림·전표 잔여 0, 감사 1
  perform public.admin_delete_test_store_order_v1(c,o,'테스트 주문',adm,'관리자');
  if exists(select 1 from public.store_account_order_requests where order_id=o) or exists(select 1 from public.store_order_requests where order_id=o)
    or exists(select 1 from public.company_notifications where order_id=o) or exists(select 1 from public.business_documents where source_key='order:'||o)
    or exists(select 1 from public.store_orders where id=o) or (select count(*) from public.admin_audit_logs where target_id=o)<>1 then raise exception 'cx163_residue'; end if;
end $$;
do $$ declare t text; begin
  for t in select name from zz_cx163_made loop execute format('drop table public.%I',t); end loop;
end $$;
\ir ../../docs/sql-drafts/2026-12-01-CX-163-admin-delete-test-order.down.sql
do $$ begin
  if to_regprocedure('public.admin_delete_test_store_order_v1(uuid,uuid,text,uuid,text)') is not null then raise exception 'cx163_down_incomplete'; end if;
end $$;
