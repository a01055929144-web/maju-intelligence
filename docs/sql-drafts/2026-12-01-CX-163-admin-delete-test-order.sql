-- CX-163 DRAFT ONLY. 운영 적용 금지: 00방 검토 → 대표 승인 문구 → 관제탑 적용, audit log 같은 트랜잭션. 사용 플래그는 기본 OFF(화면·API 쪽).
-- MAJU 관리자 전용 "테스트 주문 삭제": 주문 본체와 딸린 행을 한 트랜잭션으로 지우고 admin_audit_logs 1줄(사유·삭제 전 요약, 전화번호 없음)을 남긴다.
--  - 거부: 확정(비 draft) 전표가 붙은 주문 · 배송 중(in_delivery) 주문 · 코스 정류장/완료 기록 등 on delete restrict 로 묶인 주문(FK 위반을 order_delete_blocked_linked 로).
--  - 삭제: 주문 줄·변경 이력·멱등 기록(cascade) + 엔진 요청 기록 + 회사 알림 + draft 전표(와 줄). 행사 잔량은 주문 줄에서 계산하므로 줄이 사라지면 예약이 돌아온다.
--  - service_role 전용(관리자 세션 확인은 API 쪽). 같은 트랜잭션에서 주문 행을 잠가 진행 중 변경과 겹치지 않게 한다.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $$ begin
  if to_regclass('public.store_orders') is null or to_regclass('public.store_order_lines') is null or to_regclass('public.admin_audit_logs') is null
    or to_regclass('public.business_documents') is null then raise exception 'cx163_dependencies_required'; end if;
  if to_regprocedure('public.admin_delete_test_store_order_v1(uuid,uuid,text,uuid,text)') is not null then raise exception 'cx163_already_applied'; end if;
end $$;

create function public.admin_delete_test_store_order_v1(p_company uuid, p_order uuid, p_reason text, p_admin_user uuid, p_admin_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_order public.store_orders%rowtype; v_reason text := pg_catalog.btrim(coalesce(p_reason, '')); v_summary jsonb; v_name text;
  v_lines integer; v_docs uuid[]; v_deleted_docs integer;
begin
  if p_company is null or p_order is null or p_admin_user is null or pg_catalog.length(v_reason) not between 2 and 300
  then raise exception 'order_delete_invalid_request'; end if;
  select * into v_order from public.store_orders where company_id = p_company and id = p_order for update;
  if not found then raise exception 'order_delete_not_found'; end if;
  if v_order.status = 'in_delivery' then raise exception 'order_delete_blocked_in_delivery'; end if;
  -- 이 주문의 전표를 먼저 잠근 뒤 상태를 본다(확정 직전 경합 방지). 잠금 후 비 draft 가 하나라도 있으면 거부.
  v_docs := array(select d.id from public.business_documents d where d.company_id = p_company and d.source_type = 'order'
    and d.source_key = 'order:' || v_order.id for update);
  if exists(select 1 from public.business_documents d where d.id = any(v_docs) and d.status <> 'draft') then raise exception 'order_delete_blocked_document'; end if;

  select n.customer_name into v_name
    from public.normalized_customers n where n.company_id = p_company and n.id = v_order.customer_id;
  select count(*) into v_lines from public.store_order_lines where company_id = p_company and order_id = p_order;
  v_summary := pg_catalog.jsonb_build_object('orderId', v_order.id, 'customerName', v_name, 'deliveryDate', v_order.delivery_date, 'status', v_order.status,
    'knownTotal', v_order.known_total, 'lineCount', v_lines, 'revision', v_order.revision,
    'lines', coalesce((select pg_catalog.jsonb_agg(pg_catalog.left(l.product_name, 40) order by l.product_name) from (
        select product_name from public.store_order_lines where company_id = p_company and order_id = p_order order by product_name limit 20) l), '[]'::jsonb));

  -- 딸린 행(cascade 되지 않는 것)
  if to_regclass('public.business_document_lines') is not null and cardinality(v_docs) > 0 then
    execute 'delete from public.business_document_lines where document_id = any($1)' using v_docs;
  end if;
  delete from public.business_documents d where d.id = any(v_docs) and d.company_id = p_company and d.status = 'draft';   -- 삭제 직전 draft·회사 재확인
  get diagnostics v_deleted_docs = row_count;
  if v_deleted_docs <> cardinality(v_docs) then raise exception 'order_delete_blocked_document'; end if;
  if to_regclass('public.company_notifications') is not null then execute 'delete from public.company_notifications where company_id = $1 and order_id = $2' using p_company, p_order; end if;
  if to_regclass('public.store_account_order_requests') is not null then execute 'delete from public.store_account_order_requests where company_id = $1 and order_id = $2' using p_company, p_order; end if;
  if to_regclass('public.store_order_requests') is not null then execute 'delete from public.store_order_requests where company_id = $1 and order_id = $2' using p_company, p_order; end if;

  begin
    delete from public.store_orders where company_id = p_company and id = p_order;   -- 줄·이력·멱등 기록은 cascade
  exception when foreign_key_violation then
    raise exception 'order_delete_blocked_linked';   -- 코스 정류장·완료 기록 등(on delete restrict) — 먼저 코스에서 제외해야 한다
  end;
  insert into public.admin_audit_logs(actor_user_id, company_id, action, target_type, target_id, metadata)
    values (p_admin_user, p_company, 'admin_test_store_order_deleted', 'store_order', p_order,
      pg_catalog.jsonb_build_object('reason', v_reason, 'adminName', nullif(pg_catalog.btrim(coalesce(p_admin_name, '')), ''), 'deleted', v_summary, 'irreversible', true));
  return pg_catalog.jsonb_build_object('deleted', true, 'summary', v_summary);
end $$;

revoke all on function public.admin_delete_test_store_order_v1(uuid, uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_delete_test_store_order_v1(uuid, uuid, text, uuid, text) to service_role;
notify pgrst, 'reload schema';
commit;
