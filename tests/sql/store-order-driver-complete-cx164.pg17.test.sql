\set ON_ERROR_STOP on
-- CX-164: 기사 배송 완료 함수. store-order-one-per-day-cx157 시험 안에서 \ir 로 실행된다(실제 주문 엔진, CX-157b·N2 를 먼저 적용).
do $$ begin
  if current_database()<>'store_member_order_test' or current_setting('server_version_num')::int/10000<>17 then raise exception 'cx164_disposable_pg17_required'; end if;
end $$;
create table if not exists public.admin_audit_logs(id uuid primary key default gen_random_uuid(), actor_user_id uuid, company_id uuid, action text not null,
  target_type text, target_id uuid, metadata jsonb not null default '{}', created_at timestamptz not null default now());
grant select, insert on public.admin_audit_logs to service_role;
-- 시험 DB 에 없는 표는 합성으로 만들고 끝에 지운다.
create temp table zz_cx164_made(name text);
do $$ begin
  if to_regclass('public.customer_notes') is null then
    create table public.customer_notes(id uuid primary key default gen_random_uuid(), company_id uuid not null, customer_id uuid not null, note_type text not null, memo text not null default 'x', unique(company_id, customer_id, id));
    insert into zz_cx164_made values('customer_notes'); end if;
  if to_regclass('public.customer_attachments') is null then
    create table public.customer_attachments(id uuid primary key default gen_random_uuid(), company_id uuid not null, customer_id uuid not null, attachment_type text not null, title text not null default 'x', unique(company_id, customer_id, id));
    insert into zz_cx164_made values('customer_attachments'); end if;
end $$;
-- CX-75 시험이 깔아 둔 11/08 09 초안의 완료 기록(#410, 운영에는 없음)을 치우고 CX-164 로 다시 만든다.
drop function if exists public.complete_store_order_delivery_09(uuid,uuid,date,uuid[],jsonb,timestamptz,text,uuid,uuid,uuid[]);
drop table if exists public.store_order_delivery_completion_attachments_09, public.store_order_delivery_completion_orders_09, public.store_order_delivery_completions_09 cascade;
drop index if exists public.customer_attachments_delivery_09_scope_uq;
\ir ../../docs/sql-drafts/2026-11-30-CX-157b-customer-add-lines.sql
\ir ../../docs/sql-drafts/2026-12-01-N2-customer-complete-delivery.sql
\ir ../../docs/sql-drafts/2026-12-01-CX-164-driver-delivery-completion.sql

create function public.zz_cx164_fail(p_sql text) returns text language plpgsql as $f$
begin
  begin execute p_sql; exception when others then return sqlerrm; end;
  raise exception 'cx164_accepted_unexpectedly: %', p_sql;
end $f$;
-- 주문 하나(상태·배송지 스냅샷 유무 지정). 기준선(11/08)의 5칸은 값이 한 번 들어가면 바뀌지 않는다.
create function public.zz_cx164_order(p_date date, p_status text, p_snapshot boolean) returns uuid language plpgsql as $f$
declare o uuid;
begin
  o:=(public.place_store_account_order('00000000-0000-4000-8000-000000000001',p_date,jsonb_build_array(jsonb_build_object('productId','60000000-0000-4000-8000-000000000001','quantity',1)),gen_random_uuid(),null,null,'',
    '30000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001')->>'id')::uuid;
  update public.store_orders set status=p_status where id=o;
  if p_snapshot then update public.store_orders set delivery_customer_name_snapshot='합성 매장', delivery_address_snapshot='합성로 1' where id=o; end if;
  return o;
end $f$;
create function public.zz_cx164_call(p_order uuid, p_rev int, p_date date, p_event uuid, p_note uuid, p_att uuid[], p_company uuid default '00000000-0000-4000-8000-000000000001') returns jsonb language sql as $f$
  select public.complete_store_order_delivery_09(p_company, p_event, p_date, array[p_order], jsonb_build_object(p_order::text, p_rev), now(), 'driver:합성',
    '20000000-0000-4000-8000-000000000001', p_note, p_att) $f$;

do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; cust constant uuid:='20000000-0000-4000-8000-000000000001';
  note uuid; att1 uuid; att2 uuid; o uuid; o2 uuid; o3 uuid; o4 uuid; o5 uuid; rev int; ev uuid:=gen_random_uuid(); r jsonb; r2 jsonb;
  d1 constant date:='2099-08-03'; d2 constant date:='2099-08-04'; d3 constant date:='2099-08-05'; d4 constant date:='2099-08-06'; d5 constant date:='2099-08-07';
  q text:='select public.zz_cx164_call(%L::uuid,%s,%L::date,%L::uuid,%L::uuid,array[%L]::uuid[])';
begin
  insert into public.customer_notes(company_id,customer_id,note_type,memo) values(c,cust,'delivery','합성') returning id into note;
  insert into public.customer_attachments(company_id,customer_id,attachment_type,title) values(c,cust,'delivery_proof','합성') returning id into att1;
  insert into public.customer_attachments(company_id,customer_id,attachment_type,title) values(c,cust,'delivery_proof','합성') returning id into att2;
  o:=public.zz_cx164_order(d1,'received',true); select revision into rev from public.store_orders where id=o;
  -- 정상: received → delivered, revision+1, 기록 표·변경 이력 1건씩
  r:=public.zz_cx164_call(o,rev,d1,ev,note,array[att1]);
  if (select status from public.store_orders where id=o)<>'delivered' or (select revision from public.store_orders where id=o)<>rev+1
    or (r->'orderRevisions'->>o::text)::int<>rev+1 or (r->>'completionEventId')::uuid<>ev then raise exception 'cx164_result_%',r; end if;
  if (select count(*) from public.store_order_delivery_completion_orders_09 where order_id=o and pre_revision=rev and completed_revision=rev+1)<>1
    or (select count(*) from public.store_order_delivery_completion_attachments_09 where completion_event_id=ev)<>1
    or (select count(*) from public.store_order_change_events where order_id=o and kind='driver_delivery_completed' and revision=rev+1 and detail->>'previousStatus'='received')<>1
    then raise exception 'cx164_rows'; end if;
  -- 멱등: 같은 이벤트·같은 내용 재요청 = 같은 결과, 새 행 없음
  r2:=public.zz_cx164_call(o,rev,d1,ev,note,array[att1]);
  if r2<>r or (select count(*) from public.store_order_change_events where order_id=o and kind='driver_delivery_completed')<>1
    or (select revision from public.store_orders where id=o)<>rev+1 then raise exception 'cx164_not_idempotent'; end if;
  -- 같은 이벤트 키에 다른 내용(증빙 다름)은 충돌
  if public.zz_cx164_fail(format(q,o,rev,d1,ev,note,att2))<>'store_order_completion_idempotency_conflict' then raise exception 'cx164_conflict'; end if;
  -- 이미 delivered 인 주문을 새 이벤트로 다시 완료할 수 없다
  if public.zz_cx164_fail(format(q,o,rev+1,d1,gen_random_uuid(),note,att1))<>'store_order_completion_unavailable' then raise exception 'cx164_already_delivered'; end if;
  -- 낡은 revision 거부 + 그 이벤트 기록은 남지 않는다(전체 롤백)
  o2:=public.zz_cx164_order(d2,'in_delivery',true); select revision into rev from public.store_orders where id=o2; ev:=gen_random_uuid();
  if public.zz_cx164_fail(format(q,o2,rev+5,d2,ev,note,att1))<>'store_order_completion_revision_conflict' then raise exception 'cx164_stale'; end if;
  if exists(select 1 from public.store_order_delivery_completions_09 where completion_event_id=ev) or (select status from public.store_orders where id=o2)<>'in_delivery' then raise exception 'cx164_stale_not_rolled_back'; end if;
  -- 다른 회사·없는 증빙·배송일 불일치 거부, 주문 그대로
  if public.zz_cx164_fail(format(q,o2,rev,d2,gen_random_uuid(),gen_random_uuid(),att1))<>'store_order_completion_proof_unavailable' then raise exception 'cx164_missing_note'; end if;
  if public.zz_cx164_fail(format(q,o2,rev,d1,gen_random_uuid(),note,att1))<>'store_order_completion_unavailable' then raise exception 'cx164_wrong_date'; end if;
  if public.zz_cx164_fail(format('select public.zz_cx164_call(%L::uuid,%s,%L::date,%L::uuid,%L::uuid,array[%L]::uuid[],%L::uuid)',o2,rev,d2,gen_random_uuid(),note,att1,gen_random_uuid())) is null
    or (select status from public.store_orders where id=o2)<>'in_delivery' then raise exception 'cx164_other_company'; end if;
  -- 정상(in_delivery 에서도 완료)
  r:=public.zz_cx164_call(o2,rev,d2,gen_random_uuid(),note,array[att1,att2]);
  if (select status from public.store_orders where id=o2)<>'delivered' then raise exception 'cx164_in_delivery_complete'; end if;
  -- 취소·접수(미확인) 주문 거부
  o3:=public.zz_cx164_order(d3,'cancelled',true); select revision into rev from public.store_orders where id=o3;
  if public.zz_cx164_fail(format(q,o3,rev,d3,gen_random_uuid(),note,att1))<>'store_order_completion_unavailable' then raise exception 'cx164_cancelled'; end if;
  o4:=public.zz_cx164_order(d4,'submitted',true); select revision into rev from public.store_orders where id=o4;
  if public.zz_cx164_fail(format(q,o4,rev,d4,gen_random_uuid(),note,att1))<>'store_order_completion_unavailable' then raise exception 'cx164_submitted'; end if;
  -- 배송지 스냅샷 없는 주문 거부
  o5:=public.zz_cx164_order(d5,'received',false); select revision into rev from public.store_orders where id=o5;
  if public.zz_cx164_fail(format(q,o5,rev,d5,gen_random_uuid(),note,att1))<>'store_order_completion_snapshot_required' then raise exception 'cx164_no_snapshot'; end if;
  -- 권한
  if has_function_privilege('anon','public.complete_store_order_delivery_09(uuid,uuid,date,uuid[],jsonb,timestamptz,text,uuid,uuid,uuid[])','execute')
    or has_function_privilege('authenticated','public.complete_store_order_delivery_09(uuid,uuid,date,uuid[],jsonb,timestamptz,text,uuid,uuid,uuid[])','execute')
    or not has_function_privilege('service_role','public.complete_store_order_delivery_09(uuid,uuid,date,uuid[],jsonb,timestamptz,text,uuid,uuid,uuid[])','execute') then raise exception 'cx164_acl'; end if;
end $$;

-- down: 기본값은 기록 폐기를 거부하고 모두 보존한다.
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/2026-12-01-CX-164-driver-delivery-completion.down.sql
\set ON_ERROR_STOP on
do $$ begin
  if to_regprocedure('public.complete_store_order_delivery_09(uuid,uuid,date,uuid[],jsonb,timestamptz,text,uuid,uuid,uuid[])') is null
    or to_regclass('public.store_order_delivery_completions_09') is null
    or not exists(select 1 from public.store_order_change_events where kind='driver_delivery_completed') then raise exception 'cx164_down_did_not_refuse_live_history'; end if;
end $$;
-- 대표 확인 설정을 준 경우에만 함수·표·이력 종류를 지운다.
set cx164.discard_history_confirmed = 'yes';
\ir ../../docs/sql-drafts/2026-12-01-CX-164-driver-delivery-completion.down.sql
reset cx164.discard_history_confirmed;
do $$ begin
  if to_regprocedure('public.complete_store_order_delivery_09(uuid,uuid,date,uuid[],jsonb,timestamptz,text,uuid,uuid,uuid[])') is not null
    or to_regclass('public.store_order_delivery_completions_09') is not null
    or exists(select 1 from public.store_order_change_events where kind='driver_delivery_completed') then raise exception 'cx164_down_incomplete'; end if;
end $$;
set cx157.discard_history_confirmed = 'yes';
\ir ../../docs/sql-drafts/2026-12-01-N2-customer-complete-delivery.down.sql
\ir ../../docs/sql-drafts/2026-11-30-CX-157b-customer-add-lines.down.sql
reset cx157.discard_history_confirmed;
do $$ declare t text; begin
  for t in select name from zz_cx164_made loop execute format('drop table public.%I',t); end loop;
end $$;
