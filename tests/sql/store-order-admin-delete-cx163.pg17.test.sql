\set ON_ERROR_STOP on
-- CX-163: MAJU 관리자 테스트 주문 삭제. store-order-one-per-day-cx157 시험 안에서 \ir 로 실행된다(실제 주문 엔진).
do $$ begin
  if current_database()<>'store_member_order_test' or current_setting('server_version_num')::int/10000<>17 then raise exception 'cx163_disposable_pg17_required'; end if;
end $$;
create table if not exists public.admin_audit_logs(id uuid primary key default gen_random_uuid(), actor_user_id uuid, company_id uuid, action text not null,
  target_type text, target_id uuid, metadata jsonb not null default '{}', created_at timestamptz not null default now());
grant select, insert on public.admin_audit_logs to service_role;
\ir ../../docs/sql-drafts/2026-12-01-CX-163-admin-delete-test-order.sql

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
    or (select metadata::text from public.admin_audit_logs where action='admin_test_store_order_deleted' and target_id=o) ~ '[0-9]{2,3}-[0-9]{3,4}-[0-9]{4}'
    then raise exception 'cx163_audit'; end if;
  -- 1주문 1전표 열린 주문을 지운 뒤 같은 날 새 주문이 정상으로 만들어진다
  o2:=(public.place_store_account_order(c,'2099-07-03',jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1)),gen_random_uuid(),null,null,'',a,ou)->>'id')::uuid;
  if o2=o or (select count(*) from public.store_orders where company_id=c and delivery_date='2099-07-03' and status='submitted')<>1 then raise exception 'cx163_new_order_after_delete'; end if;
  -- 권한
  if has_function_privilege('anon','public.admin_delete_test_store_order_v1(uuid,uuid,text,uuid,text)','execute')
    or has_function_privilege('authenticated','public.admin_delete_test_store_order_v1(uuid,uuid,text,uuid,text)','execute')
    or not has_function_privilege('service_role','public.admin_delete_test_store_order_v1(uuid,uuid,text,uuid,text)','execute') then raise exception 'cx163_acl'; end if;
end $$;
\ir ../../docs/sql-drafts/2026-12-01-CX-163-admin-delete-test-order.down.sql
do $$ begin
  if to_regprocedure('public.admin_delete_test_store_order_v1(uuid,uuid,text,uuid,text)') is not null then raise exception 'cx163_down_incomplete'; end if;
end $$;
