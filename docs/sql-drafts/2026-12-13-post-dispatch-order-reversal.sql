-- DRAFT ONLY: 출고 직후 주문과 확정 매출 전표를 한 트랜잭션에서 취소한다.
-- 운영 적용·API 연결·배송 완료 주문 취소는 별도 승인 전 금지한다.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $$ begin
  if to_regclass('public.store_orders') is null
    or to_regclass('public.business_documents') is null
    or to_regclass('public.business_document_payment_allocations') is null
    or to_regclass('public.tax_invoice_documents') is null
    or to_regclass('public.company_members') is null
    or to_regclass('public.admin_audit_logs') is null
    or to_regprocedure('public.cancel_business_document(uuid,uuid,uuid,text,text)') is null then
    raise exception 'post_dispatch_order_reversal_dependencies_missing';
  end if;
end $$;

create function public.reverse_dispatched_store_order_v1(
  p_company_id uuid,
  p_order_id uuid,
  p_expected_revision integer,
  p_reason text,
  p_idempotency_key uuid,
  p_actor_user_id uuid,
  p_actor_name text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.store_orders%rowtype;
  v_document public.business_documents%rowtype;
  v_document_ids uuid[];
  v_reason text := btrim(coalesce(p_reason, ''));
  v_actor_count integer;
  v_allowed_actor_count integer;
  v_request_count integer;
  v_request public.admin_audit_logs%rowtype;
  v_result jsonb;
begin
  if p_company_id is null or p_order_id is null or p_actor_user_id is null
    or p_idempotency_key is null or p_expected_revision is null or p_expected_revision < 1
    or char_length(v_reason) not between 1 and 500
    or char_length(btrim(coalesce(p_actor_name, ''))) not between 1 and 200 then
    raise exception 'post_dispatch_order_reversal_invalid_request';
  end if;

  select count(*), count(*) filter (
      where coalesce(permission_role, role) in ('owner', 'manager')
    )
    into v_actor_count, v_allowed_actor_count
  from public.company_members
  where company_id = p_company_id and user_id = p_actor_user_id and status = 'active';
  if v_actor_count <> 1 or v_allowed_actor_count <> 1 then
    raise exception 'post_dispatch_order_reversal_actor_forbidden';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(
    p_company_id::text || ':post-dispatch-order-reversal:' || p_idempotency_key::text, 0));

  select count(*) into v_request_count
  from public.admin_audit_logs
  where company_id = p_company_id
    and action = 'dispatched_store_order_reversed'
    and metadata->>'requestKey' = p_idempotency_key::text;
  if v_request_count > 1 then raise exception 'post_dispatch_order_reversal_idempotency_corrupt'; end if;
  if v_request_count = 1 then
    select * into v_request
    from public.admin_audit_logs
    where company_id = p_company_id
      and action = 'dispatched_store_order_reversed'
      and metadata->>'requestKey' = p_idempotency_key::text
    limit 1;
    if v_request.target_id is distinct from p_order_id
      or v_request.metadata->>'expectedRevision' is distinct from p_expected_revision::text
      or v_request.metadata->>'reason' is distinct from v_reason
      or v_request.metadata->>'actorUserId' is distinct from p_actor_user_id::text then
      raise exception 'post_dispatch_order_reversal_idempotency_conflict';
    end if;
    return jsonb_set(v_request.metadata->'result', '{replayed}', 'true'::jsonb);
  end if;

  select * into v_order
  from public.store_orders
  where company_id = p_company_id and id = p_order_id
  for update;
  if not found or v_order.status <> 'in_delivery'
    or v_order.revision is distinct from p_expected_revision then
    raise exception 'post_dispatch_order_reversal_state_conflict';
  end if;

  select array_agg(id order by id) into v_document_ids
  from public.business_documents
  where company_id = p_company_id
    and document_type = 'sale'
    and source_type = 'order'
    and source_id = p_order_id
    and source_key = 'order:' || p_order_id;
  if coalesce(cardinality(v_document_ids), 0) <> 1 then
    raise exception 'post_dispatch_order_reversal_document_conflict';
  end if;

  select * into v_document
  from public.business_documents
  where company_id = p_company_id and id = v_document_ids[1]
  for update;
  if v_document.status <> 'confirmed'
    or v_document.customer_id is distinct from v_order.customer_id then
    raise exception 'post_dispatch_order_reversal_document_conflict';
  end if;
  if exists (
    select 1 from public.business_document_payment_allocations
    where company_id = p_company_id and document_id = v_document.id
  ) then raise exception 'post_dispatch_order_reversal_payment_linked'; end if;
  if exists (
    select 1 from public.business_documents
    where company_id = p_company_id and original_document_id = v_document.id and status = 'confirmed'
  ) then raise exception 'post_dispatch_order_reversal_return_linked'; end if;
  if v_document.tax_invoice_locked_at is not null or exists (
    select 1 from public.tax_invoice_documents
    where company_id = p_company_id and document_id = v_document.id
  ) then raise exception 'post_dispatch_order_reversal_tax_invoice_linked'; end if;

  select * into v_document from public.cancel_business_document(
    p_company_id, v_document.id, p_actor_user_id, p_actor_name, v_reason);

  update public.store_orders
  set status = 'cancelled', revision = revision + 1, updated_at = clock_timestamp()
  where company_id = p_company_id and id = p_order_id
    and status = 'in_delivery' and revision = p_expected_revision
  returning * into v_order;
  if not found then raise exception 'post_dispatch_order_reversal_state_conflict'; end if;

  v_result := jsonb_build_object(
    'orderId', v_order.id,
    'status', v_order.status,
    'revision', v_order.revision,
    'documentId', v_document.id,
    'documentStatus', v_document.status,
    'replayed', false
  );
  insert into public.admin_audit_logs(
    actor_user_id, company_id, action, target_type, target_id, metadata
  ) values (
    p_actor_user_id, p_company_id, 'dispatched_store_order_reversed', 'store_order', p_order_id,
    jsonb_build_object(
      'actorName', nullif(btrim(coalesce(p_actor_name, '')), ''),
      'actorUserId', p_actor_user_id,
      'documentId', v_document.id,
      'expectedRevision', p_expected_revision,
      'reason', v_reason,
      'requestKey', p_idempotency_key,
      'result', v_result
    )
  );
  return v_result;
end;
$$;

revoke all on function public.reverse_dispatched_store_order_v1(uuid,uuid,integer,text,uuid,uuid,text)
  from public, anon, authenticated;
grant execute on function public.reverse_dispatched_store_order_v1(uuid,uuid,integer,text,uuid,uuid,text)
  to service_role;
notify pgrst, 'reload schema';
commit;
