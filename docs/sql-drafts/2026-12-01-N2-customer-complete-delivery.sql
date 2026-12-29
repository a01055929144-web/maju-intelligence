-- N2 DRAFT ONLY. 운영 적용 금지: CX-157b(적용 완료) 위에서, 대표 승인 문구 + audit log 같은 트랜잭션.
-- 시스템 밖(전화·직접)으로 배송된 확인된 주문을 고객사(대표·관리자)가 직접 [배송 완료] 처리한다.
--  - 상태 전이는 이 함수 한 곳: received·in_delivery → delivered. 사유(2~300자)·완료 시각 필수, 변경 이력(kind manual_delivery_completed)·감사 로그 기록.
--  - 멱등: store_order_request_results(scope='manual_complete') — 같은 키 재시도 = 같은 결과, 내용이 다르면 충돌.
--  - 접수(submitted) 주문은 먼저 확인해야 하므로 거부. 낡은 revision 거부. 전표·입금·코스 정류장은 건드리지 않는다(기사 화면의 정상 완료 경로와 별개).
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $$ begin
  if to_regprocedure('public.customer_add_store_order_lines_v1(uuid,uuid,integer,jsonb,uuid,uuid,text)') is null
    or to_regclass('public.store_order_request_results') is null or to_regclass('public.store_order_change_events') is null
    or to_regclass('public.admin_audit_logs') is null then raise exception 'n2_dependencies_required'; end if;
  if to_regprocedure('public.customer_complete_store_order_v1(uuid,uuid,integer,text,timestamptz,uuid,uuid,text)') is not null then raise exception 'n2_already_applied'; end if;
end $$;

alter table public.store_order_change_events drop constraint store_order_change_events_kind_check;
alter table public.store_order_change_events add constraint store_order_change_events_kind_check
  check (kind in ('created','merged','edited','reopened','customer_added','manual_delivery_completed'));

create function public.customer_complete_store_order_v1(
  p_company uuid, p_order uuid, p_expected_revision integer, p_reason text, p_completed_at timestamptz,
  p_idempotency_key uuid, p_actor_user uuid, p_actor_name text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_order public.store_orders%rowtype; v_led public.store_order_request_results%rowtype;
  v_reason text := pg_catalog.btrim(coalesce(p_reason, '')); v_name text := nullif(pg_catalog.btrim(coalesce(p_actor_name, '')), '');
  v_hash text; v_prev text; v_result jsonb;
begin
  if p_company is null or p_order is null or p_idempotency_key is null or p_completed_at is null
    or p_expected_revision is null or p_expected_revision < 1 or pg_catalog.length(v_reason) not between 2 and 300
  then raise exception 'order_complete_invalid_request'; end if;
  if p_completed_at > pg_catalog.clock_timestamp() + interval '5 minutes' then raise exception 'order_complete_future_time'; end if;
  v_hash := pg_catalog.md5(p_order::text || ':' || p_expected_revision::text || ':' || v_reason || ':' || p_completed_at::text);

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_company::text || ':key:' || p_idempotency_key::text, 157));
  select * into v_led from public.store_order_request_results where company_id = p_company and scope = 'manual_complete' and idempotency_key = p_idempotency_key;
  if found then
    if v_led.fingerprint <> v_hash then raise exception 'order_complete_idempotency_conflict'; end if;
    return v_led.result;
  end if;

  select * into v_order from public.store_orders where company_id = p_company and id = p_order for update;
  if not found then raise exception 'order_complete_invalid_status'; end if;
  if v_order.status = 'submitted' then raise exception 'order_complete_not_confirmed'; end if;
  if v_order.status not in ('received', 'in_delivery') then raise exception 'order_complete_invalid_status'; end if;
  if v_order.revision is distinct from p_expected_revision then raise exception 'order_revision_conflict'; end if;
  if p_completed_at < v_order.submitted_at then raise exception 'order_complete_before_submitted'; end if;
  v_prev := v_order.status;

  update public.store_orders set status = 'delivered', revision = revision + 1, updated_at = pg_catalog.now() where company_id = p_company and id = p_order
    returning * into v_order;
  v_result := pg_catalog.jsonb_build_object('id', v_order.id, 'status', v_order.status, 'revision', v_order.revision, 'previousStatus', v_prev,
    'completedAt', p_completed_at);
  insert into public.store_order_change_events(company_id, order_id, kind, actor_user_id, revision, detail)
    values (p_company, p_order, 'manual_delivery_completed', p_actor_user, v_order.revision,
      pg_catalog.jsonb_build_object('reason', v_reason, 'completedAt', p_completed_at, 'previousStatus', v_prev, 'actorName', v_name));
  insert into public.store_order_request_results(company_id, scope, idempotency_key, fingerprint, order_id, result)
    values (p_company, 'manual_complete', p_idempotency_key, v_hash, p_order, v_result);
  insert into public.admin_audit_logs(actor_user_id, company_id, action, target_type, target_id, metadata)
    values (p_actor_user, p_company, 'customer_store_order_delivery_completed', 'store_order', p_order,
      pg_catalog.jsonb_build_object('actorName', v_name, 'requestKey', p_idempotency_key, 'reason', v_reason, 'completedAt', p_completed_at, 'previousStatus', v_prev));
  return v_result;
end $$;

revoke all on function public.customer_complete_store_order_v1(uuid, uuid, integer, text, timestamptz, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.customer_complete_store_order_v1(uuid, uuid, integer, text, timestamptz, uuid, uuid, text) to service_role;
notify pgrst, 'reload schema';
commit;
