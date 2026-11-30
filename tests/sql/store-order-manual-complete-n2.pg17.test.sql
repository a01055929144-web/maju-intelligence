\set ON_ERROR_STOP on
-- N2: 고객사 수동 배송 완료. store-order-one-per-day-cx157 시험 안에서 \ir 로 실행된다(실제 주문 엔진, CX-157b 를 먼저 적용).
do $$ begin
  if current_database()<>'store_member_order_test' or current_setting('server_version_num')::int/10000<>17 then raise exception 'n2_disposable_pg17_required'; end if;
end $$;
create table if not exists public.admin_audit_logs(id uuid primary key default gen_random_uuid(), actor_user_id uuid, company_id uuid, action text not null,
  target_type text, target_id uuid, metadata jsonb not null default '{}', created_at timestamptz not null default now());
grant select, insert on public.admin_audit_logs to service_role;
\ir ../../docs/sql-drafts/2026-11-30-CX-157b-customer-add-lines.sql
\ir ../../docs/sql-drafts/2026-12-01-N2-customer-complete-delivery.sql

create function public.zz_n2_fail(p_sql text) returns text language plpgsql as $f$
begin
  begin execute p_sql; exception when others then return sqlerrm; end;
  raise exception 'n2_accepted_unexpectedly: %', p_sql;
end $f$;
create function public.zz_n2_complete(p_order uuid, p_rev int, p_reason text, p_at timestamptz, p_key uuid default gen_random_uuid()) returns jsonb language sql as $f$
  select public.customer_complete_store_order_v1('00000000-0000-4000-8000-000000000001', p_order, p_rev, p_reason, p_at, p_key, '50000000-0000-4000-8000-000000000002', '합성 유통사') $f$;

do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; o uuid; o2 uuid; rev int; r jsonb; r2 jsonb; k uuid:=gen_random_uuid(); n_ev int; n_aud int;
  at_ts timestamptz:=now();   -- 이 트랜잭션에서 방금 접수한 주문이라 접수 시각과 같거나 뒤여야 한다
  mk text := 'select public.zz_n2_complete(%L::uuid,%s,%L,%L::timestamptz)';
begin
  o:=(public.place_store_account_order(c,'2099-06-01',jsonb_build_array(jsonb_build_object('productId','60000000-0000-4000-8000-000000000001','quantity',1)),gen_random_uuid(),null,null,'',
    '30000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001')->>'id')::uuid;
  select revision into rev from public.store_orders where id=o;
  -- 접수(submitted) 주문은 먼저 확인해야 한다
  if public.zz_n2_fail(format(mk,o,rev,'전화 배송',at_ts))<>'order_complete_not_confirmed' then raise exception 'n2_submitted_accepted'; end if;
  update public.store_orders set status='received' where id=o; select revision into rev from public.store_orders where id=o;
  -- 입력 검증: 사유 짧음·미래 시각·접수 이전 시각·낡은 revision
  if public.zz_n2_fail(format(mk,o,rev,'전화 배송',now()-interval '1 day'))<>'order_complete_before_submitted' then raise exception 'n2_before_submitted'; end if;
  if public.zz_n2_fail(format(mk,o,rev,'a',at_ts))<>'order_complete_invalid_request' then raise exception 'n2_short_reason'; end if;
  if public.zz_n2_fail(format(mk,o,rev,'전화 배송',clock_timestamp()+interval '1 day'))<>'order_complete_future_time' then raise exception 'n2_future'; end if;
  if public.zz_n2_fail(format(mk,o,rev+5,'전화 배송',at_ts))<>'order_revision_conflict' then raise exception 'n2_stale'; end if;
  -- 정상: received → delivered, 이력·감사·멱등 한 번씩
  r:=public.zz_n2_complete(o,rev,'전화 주문으로 직접 배송',at_ts,k);
  if (select status from public.store_orders where id=o)<>'delivered' or (r->>'status')<>'delivered' or (r->>'previousStatus')<>'received' or (r->>'revision')::int<>rev+1
    then raise exception 'n2_result_%',r; end if;
  select count(*) into n_ev from public.store_order_change_events where order_id=o and kind='manual_delivery_completed' and detail->>'reason'='전화 주문으로 직접 배송';
  select count(*) into n_aud from public.admin_audit_logs where action='customer_store_order_delivery_completed' and target_id=o;
  if n_ev<>1 or n_aud<>1 then raise exception 'n2_history_%_%',n_ev,n_aud; end if;
  -- 같은 키 재시도 = 같은 결과(다시 처리 안 함), 내용이 다르면 충돌
  r2:=public.zz_n2_complete(o,rev,'전화 주문으로 직접 배송',at_ts,k);
  if r2<>r or (select count(*) from public.store_order_change_events where order_id=o and kind='manual_delivery_completed')<>1 then raise exception 'n2_replay'; end if;
  if public.zz_n2_fail(format('select public.zz_n2_complete(%L::uuid,%s,%L,%L::timestamptz,%L::uuid)',o,rev,'다른 사유',at_ts,k))<>'order_complete_idempotency_conflict' then raise exception 'n2_conflict'; end if;
  -- 이미 완료된 주문은 다시 완료할 수 없다
  select revision into rev from public.store_orders where id=o;
  if public.zz_n2_fail(format(mk,o,rev,'전화 배송',at_ts))<>'order_complete_invalid_status' then raise exception 'n2_double_complete'; end if;
  -- 배송 중(in_delivery)도 가능
  o2:=(public.place_store_account_order(c,'2099-06-02',jsonb_build_array(jsonb_build_object('productId','60000000-0000-4000-8000-000000000001','quantity',1)),gen_random_uuid(),null,null,'',
    '30000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001')->>'id')::uuid;
  update public.store_orders set status='in_delivery' where id=o2; select revision into rev from public.store_orders where id=o2;
  if (public.zz_n2_complete(o2,rev,'기사 앱 없이 배송',at_ts)->>'previousStatus')<>'in_delivery' then raise exception 'n2_in_delivery'; end if;
  -- 권한: service_role 만
  if has_function_privilege('anon','public.customer_complete_store_order_v1(uuid,uuid,integer,text,timestamptz,uuid,uuid,text)','execute')
    or has_function_privilege('authenticated','public.customer_complete_store_order_v1(uuid,uuid,integer,text,timestamptz,uuid,uuid,text)','execute')
    or not has_function_privilege('service_role','public.customer_complete_store_order_v1(uuid,uuid,integer,text,timestamptz,uuid,uuid,text)','execute') then raise exception 'n2_acl'; end if;
end $$;

-- down: 이력이 있으면 거부, 폐기 확인 때만(그리고 157b 도 정리)
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/2026-12-01-N2-customer-complete-delivery.down.sql
\set ON_ERROR_STOP on
do $$ begin
  if to_regprocedure('public.customer_complete_store_order_v1(uuid,uuid,integer,text,timestamptz,uuid,uuid,text)') is null then raise exception 'n2_down_ran_with_history'; end if;
end $$;
set cx157.discard_history_confirmed = 'yes';
\ir ../../docs/sql-drafts/2026-12-01-N2-customer-complete-delivery.down.sql
\ir ../../docs/sql-drafts/2026-11-30-CX-157b-customer-add-lines.down.sql
reset cx157.discard_history_confirmed;
do $$ begin
  if to_regprocedure('public.customer_complete_store_order_v1(uuid,uuid,integer,text,timestamptz,uuid,uuid,text)') is not null
    or exists(select 1 from public.store_order_change_events where kind='manual_delivery_completed') then raise exception 'n2_down_incomplete'; end if;
end $$;
