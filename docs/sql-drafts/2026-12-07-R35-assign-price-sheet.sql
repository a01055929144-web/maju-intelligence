-- R35 결정 4 초안(미적용). 운영 DB에 실행하지 않는다 — 대표 승인 후에만.
-- 담당자가 매장에 적용 단가표를 직접 지정한다. 같은 매장의 기존 단가표 연결은 끝내고 새 연결 1건을 만든다.
-- 견적 연결과 계약 단가는 건드리지 않는다. 담당자 권한 검사는 호출하는 서버 API가 한다.
begin;

-- 지정한 연결 표시. 가격 우선순위는 2026-12-07-R35-assigned-sheet-priority.sql에서 쓴다.
alter table public.customer_pricing_document_links add column assigned_by_staff boolean not null default false;

create function public.assign_customer_price_sheet_v1(
  p_company_id uuid, p_customer_id uuid, p_document_id uuid, p_actor_user_id uuid, p_actor_name text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_version uuid;
  v_content jsonb;
  v_previous public.customer_pricing_document_links%rowtype;
  v_link uuid;
begin
  -- 같은 매장에 대한 동시 지정은 거래처 행 잠금으로 순서대로 처리한다.
  perform 1 from public.normalized_customers where company_id = p_company_id and id = p_customer_id for update;
  if not found then raise exception 'price_sheet_customer_not_found'; end if;

  select v.id, v.content into v_version, v_content
    from public.pricing_documents d
    join public.pricing_document_versions v on v.company_id = d.company_id and v.document_id = d.id
    where d.company_id = p_company_id and d.id = p_document_id and d.kind = 'sheet' and d.archived_at is null
      and v.published_at is not null
    order by v.published_at desc, v.id desc limit 1;
  if v_version is null then raise exception 'price_sheet_not_available'; end if;
  if coalesce((v_content->>'validUntil')::date < (now() at time zone 'Asia/Seoul')::date, true)
    then raise exception 'price_sheet_expired'; end if;
  if not coalesce((v_content->>'showPrice')::boolean, false) then raise exception 'price_sheet_hides_price'; end if;

  select * into v_previous from public.customer_pricing_document_links
    where company_id = p_company_id and customer_id = p_customer_id and document_kind = 'sheet' and active;
  if v_previous.document_version_id = v_version and v_previous.assigned_by_staff then
    return jsonb_build_object('linkId', v_previous.id, 'documentVersionId', v_version, 'changed', false);
  end if;

  update public.customer_pricing_document_links set active = false, ended_at = clock_timestamp()
    where id = v_previous.id;
  insert into public.customer_pricing_document_links
    (company_id, customer_id, document_id, document_version_id, document_kind, price_priority, assigned_by_staff)
    values (p_company_id, p_customer_id, p_document_id, v_version, 'sheet', 2, true)
    returning id into v_link;

  insert into public.admin_audit_logs (actor_user_id, company_id, action, target_type, target_id, metadata)
    values (p_actor_user_id, p_company_id, 'customer_price_sheet_assigned', 'customer', p_customer_id,
      jsonb_build_object('actorName', nullif(btrim(coalesce(p_actor_name, '')), ''),
        'documentId', p_document_id, 'documentVersionId', v_version,
        'previousDocumentId', v_previous.document_id, 'previousDocumentVersionId', v_previous.document_version_id));

  return jsonb_build_object('linkId', v_link, 'documentVersionId', v_version, 'changed', true);
end $$;

revoke all on function public.assign_customer_price_sheet_v1(uuid,uuid,uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.assign_customer_price_sheet_v1(uuid,uuid,uuid,uuid,text) to service_role;
notify pgrst, 'reload schema';

commit;
