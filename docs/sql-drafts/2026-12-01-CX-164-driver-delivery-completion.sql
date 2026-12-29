-- CX-164 DRAFT ONLY. 운영 적용 금지: 00방 검토 → 대표 승인 문구 → 관제탑 적용, audit log 같은 트랜잭션.
-- 기사 [배송 완료] 운영 DB 함수. #410 head 220b9c1 의 09 완료 SQL 을 현재 운영 스키마 기준으로 다시 씀.
--  - 새로 만드는 것: 완료 기록 표 3개(completions·completion_orders·completion_attachments, 09 원안과 같은 모양) + complete_store_order_delivery_09 + 변경 이력 kind 'driver_delivery_completed'.
--  - 만들지 않는 것: store_order_delivery_requests_09·place_store_order_with_delivery_snapshot_09(주문 생성은 R23-b 트리거가 배송지 스냅샷을 기록한다), 스냅샷 칸·불변 가드.
--  - 상태 전이는 N2 와 같은 규칙: received·in_delivery → delivered (submitted·cancelled·delivered 거부), revision 일치, 변경 이력 기록, 같은 completion_event_id 재요청은 같은 결과(멱등).
--  - security definer + service_role 만 execute. 회사 경계(company_id)는 모든 조회·잠금에 포함.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $$ declare c text; begin
  if to_regprocedure('public.customer_complete_store_order_v1(uuid,uuid,integer,text,timestamptz,uuid,uuid,text)') is null
    or to_regclass('public.store_order_change_events') is null or to_regclass('public.customer_notes') is null
    or to_regclass('public.customer_attachments') is null or to_regclass('public.normalized_customers') is null then raise exception 'cx164_dependencies_required'; end if;
  foreach c in array array['delivery_customer_name_snapshot','delivery_address_snapshot'] loop
    if not exists(select 1 from pg_attribute where attrelid = 'public.store_orders'::regclass and attname = c and atttypid = 'text'::regtype and not attisdropped)
    then raise exception 'cx164_delivery_snapshot_required'; end if;
  end loop;
  if to_regclass('public.store_order_delivery_completions_09') is not null or to_regclass('public.store_order_delivery_completion_orders_09') is not null
    or to_regprocedure('public.complete_store_order_delivery_09(uuid,uuid,date,uuid[],jsonb,timestamptz,text,uuid,uuid,uuid[])') is not null then raise exception 'cx164_already_applied'; end if;
end $$;

alter table public.store_order_change_events drop constraint store_order_change_events_kind_check;
alter table public.store_order_change_events add constraint store_order_change_events_kind_check
  check (kind in ('created','merged','edited','reopened','customer_added','manual_delivery_completed','driver_delivery_completed'));

-- 증빙 첨부가 (회사, 거래처, id)로 참조되도록 하는 키(내용은 건드리지 않는다).
create unique index customer_attachments_delivery_09_scope_uq on public.customer_attachments(company_id, customer_id, id);
create table public.store_order_delivery_completions_09 (
  company_id uuid not null references public.companies(id) on delete cascade,
  completion_event_id uuid not null, actor_key text not null check (length(actor_key) between 1 and 200),
  completed_at timestamptz not null,
  customer_id uuid not null, note_id uuid not null,
  request_fingerprint text not null check (request_fingerprint ~ '^[0-9a-f]{32}$'),
  result jsonb not null check (jsonb_typeof(result) = 'object'),
  created_at timestamptz not null default clock_timestamp(),
  primary key (company_id, completion_event_id),
  unique (company_id, completion_event_id, customer_id),
  foreign key (company_id, customer_id) references public.normalized_customers(company_id, id) on delete no action deferrable initially deferred,
  foreign key (company_id, customer_id, note_id) references public.customer_notes(company_id, customer_id, id) on delete no action deferrable initially deferred
);
create table public.store_order_delivery_completion_orders_09 (
  company_id uuid not null references public.companies(id) on delete cascade,
  completion_event_id uuid not null, order_id uuid not null,
  pre_revision integer not null check (pre_revision between 1 and 2147483646),
  completed_revision integer not null check (completed_revision = pre_revision + 1),
  primary key (company_id, completion_event_id, order_id),
  unique (company_id, order_id),
  foreign key (company_id, completion_event_id) references public.store_order_delivery_completions_09(company_id, completion_event_id) on delete no action deferrable initially deferred,
  foreign key (company_id, order_id) references public.store_orders(company_id, id) on delete no action deferrable initially deferred
);
create table public.store_order_delivery_completion_attachments_09 (
  company_id uuid not null references public.companies(id) on delete cascade,
  completion_event_id uuid not null, customer_id uuid not null, attachment_id uuid not null,
  primary key (company_id, completion_event_id, attachment_id),
  foreign key (company_id, completion_event_id, customer_id) references public.store_order_delivery_completions_09(company_id, completion_event_id, customer_id) on delete no action deferrable initially deferred,
  foreign key (company_id, customer_id, attachment_id) references public.customer_attachments(company_id, customer_id, id) on delete no action deferrable initially deferred
);
alter table public.store_order_delivery_completions_09 enable row level security;
alter table public.store_order_delivery_completion_orders_09 enable row level security;
alter table public.store_order_delivery_completion_attachments_09 enable row level security;
revoke all on public.store_order_delivery_completions_09, public.store_order_delivery_completion_orders_09, public.store_order_delivery_completion_attachments_09 from public, anon, authenticated, service_role;
grant select, insert on public.store_order_delivery_completions_09, public.store_order_delivery_completion_orders_09, public.store_order_delivery_completion_attachments_09 to service_role;

create function public.complete_store_order_delivery_09(
  p_company uuid, p_completion_event_id uuid, p_delivery_date date, p_order_ids uuid[],
  p_expected_revisions jsonb, p_completed_at timestamptz, p_actor_key text,
  p_customer_id uuid, p_note_id uuid, p_attachment_ids uuid[]
) returns jsonb language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  v_ids uuid[]; v_attachments uuid[]; v_id uuid; v_revision integer; v_count integer;
  v_expected jsonb := '{}'; v_after jsonb := '{}'; v_result jsonb; v_fingerprint text;
  v_existing public.store_order_delivery_completions_09%rowtype; v_order public.store_orders%rowtype;
begin
  if p_company is null or p_completion_event_id is null or p_delivery_date is null
    or p_customer_id is null or p_note_id is null or p_attachment_ids is null
    or cardinality(p_attachment_ids) not between 1 and 100 or array_position(p_attachment_ids, null) is not null
    or p_order_ids is null or cardinality(p_order_ids) not between 1 and 100 or array_position(p_order_ids, null) is not null
    or p_completed_at is null or not isfinite(p_completed_at) or p_completed_at > clock_timestamp() + interval '5 minutes'
    or p_actor_key is null or length(btrim(p_actor_key)) not between 1 and 200
    or jsonb_typeof(p_expected_revisions) is distinct from 'object' then raise exception 'store_order_completion_invalid'; end if;
  select array_agg(id order by id), count(distinct id) into v_ids, v_count from unnest(p_order_ids) as supplied(id);
  if v_count <> cardinality(p_order_ids) or (select count(*) from jsonb_object_keys(p_expected_revisions)) <> v_count then
    raise exception 'store_order_completion_invalid';
  end if;
  select array_agg(id order by id), count(distinct id) into v_attachments, v_count from unnest(p_attachment_ids) as supplied(id);
  if v_count <> cardinality(p_attachment_ids) then raise exception 'store_order_completion_proof_invalid'; end if;
  foreach v_id in array v_ids loop
    if jsonb_typeof(p_expected_revisions -> v_id::text) is distinct from 'number'
      or (p_expected_revisions ->> v_id::text) !~ '^[1-9][0-9]*$' then raise exception 'store_order_completion_invalid'; end if;
    if (p_expected_revisions ->> v_id::text)::numeric > 2147483646 then raise exception 'store_order_completion_invalid'; end if;
    v_revision := (p_expected_revisions ->> v_id::text)::integer;
    v_expected := v_expected || jsonb_build_object(v_id::text, v_revision);
    v_after := v_after || jsonb_build_object(v_id::text, v_revision + 1);
  end loop;
  v_fingerprint := md5(jsonb_build_object('orderIds', v_ids, 'expectedRevisions', v_expected, 'deliveryDate', p_delivery_date,
    'completedAt', p_completed_at, 'actorKey', btrim(p_actor_key), 'customerId', p_customer_id, 'noteId', p_note_id, 'attachmentIds', v_attachments)::text);
  v_result := jsonb_build_object('companyId', p_company, 'deliveryDate', p_delivery_date, 'completionEventId', p_completion_event_id,
    'completedAt', p_completed_at, 'orderIds', v_ids, 'orderRevisions', v_after,
    'customerId', p_customer_id, 'noteId', p_note_id, 'attachmentIds', v_attachments);
  -- 같은 이벤트 키는 유일 삽입으로 선점한다(동시 동일 요청은 기다렸다 같은 결과). 검증 실패 시 이 삽입도 함께 롤백된다.
  insert into public.store_order_delivery_completions_09(company_id, completion_event_id, actor_key, completed_at, customer_id, note_id, request_fingerprint, result)
    values (p_company, p_completion_event_id, btrim(p_actor_key), p_completed_at, p_customer_id, p_note_id, v_fingerprint, v_result) on conflict do nothing;
  if not found then
    select * into v_existing from public.store_order_delivery_completions_09
      where company_id = p_company and completion_event_id = p_completion_event_id;
    if v_existing.request_fingerprint is distinct from v_fingerprint then raise exception 'store_order_completion_idempotency_conflict'; end if;
    return v_existing.result;
  end if;
  perform 1 from public.customer_notes where company_id = p_company and customer_id = p_customer_id and id = p_note_id and note_type = 'delivery' for share;
  if not found then raise exception 'store_order_completion_proof_unavailable'; end if;
  perform 1 from public.customer_attachments where company_id = p_company and customer_id = p_customer_id
    and id = any(v_attachments) and attachment_type = 'delivery_proof' order by id for share;
  get diagnostics v_count = row_count;
  if v_count <> cardinality(v_attachments) then raise exception 'store_order_completion_proof_unavailable'; end if;
  perform 1 from public.store_orders where company_id = p_company and id = any(v_ids) order by id for update;
  get diagnostics v_count = row_count;
  if v_count <> cardinality(v_ids) then raise exception 'store_order_completion_unavailable'; end if;
  if exists(select 1 from public.store_orders where company_id = p_company and id = any(v_ids) and customer_id is distinct from p_customer_id) then
    raise exception 'store_order_completion_customer_mismatch';
  end if;
  for v_order in select * from public.store_orders where company_id = p_company and id = any(v_ids) order by id loop
    -- N2 와 같은 규칙: 접수(submitted)는 먼저 확인해야 하고, delivered·cancelled 는 거부.
    if v_order.status not in ('received', 'in_delivery') or v_order.delivery_date <> p_delivery_date
      or p_completed_at < v_order.submitted_at then raise exception 'store_order_completion_unavailable'; end if;
    if v_order.revision <> (v_expected ->> v_order.id::text)::integer then raise exception 'store_order_completion_revision_conflict'; end if;
    if v_order.delivery_customer_name_snapshot is null or v_order.delivery_address_snapshot is null then
      raise exception 'store_order_completion_snapshot_required';
    end if;
  end loop;
  insert into public.store_order_delivery_completion_orders_09(company_id, completion_event_id, order_id, pre_revision, completed_revision)
    select p_company, p_completion_event_id, id, (v_expected ->> id::text)::integer, (v_after ->> id::text)::integer from unnest(v_ids) as completed(id);
  insert into public.store_order_delivery_completion_attachments_09(company_id, completion_event_id, customer_id, attachment_id)
    select p_company, p_completion_event_id, p_customer_id, id from unnest(v_attachments) as proof(id);
  with before_rows as (select id, status from public.store_orders where company_id = p_company and id = any(v_ids)),
  done as (
    update public.store_orders o set status = 'delivered', revision = o.revision + 1, updated_at = clock_timestamp()
      from before_rows b where o.company_id = p_company and o.id = b.id returning o.id, o.revision, b.status as previous_status)
  insert into public.store_order_change_events(company_id, order_id, kind, actor_user_id, revision, detail)
    select p_company, d.id, 'driver_delivery_completed', null, d.revision,
      jsonb_build_object('completionEventId', p_completion_event_id, 'completedAt', p_completed_at, 'previousStatus', d.previous_status,
        'actorKey', btrim(p_actor_key), 'noteId', p_note_id) from done d;
  return v_result;
end $$;

revoke all on function public.complete_store_order_delivery_09(uuid, uuid, date, uuid[], jsonb, timestamptz, text, uuid, uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.complete_store_order_delivery_09(uuid, uuid, date, uuid[], jsonb, timestamptz, text, uuid, uuid, uuid[]) to service_role;
notify pgrst, 'reload schema';
commit;
