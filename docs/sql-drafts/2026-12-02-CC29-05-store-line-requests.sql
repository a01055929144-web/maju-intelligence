-- DRAFT ONLY. CC29-05: 매장이 주문을 낸 뒤 품목별 요청사항을 저장한다(제출 RPC 5개는 고치지 않는다).
-- 운영 DB 사실(12/1 읽기 확인): store_order_lines.line_memo 는 1~50자, memo_kind 는 product/packing/delivery/complaint 만 허용,
--   line_memo 와 memo_kind 는 함께 null 이거나 함께 값이 있어야 한다(기존 CHECK 유지). 그래서 이 RPC 는 50자·기존 종류(기본 product)를 쓰고,
--   매장이 쓴 요청을 구분하려고 memo_source('store') 칸만 더한다(nullable, 기존 줄·고객사 메모는 null 그대로).
-- 쓰기는 주문 revision 이 같고 잠금 사유가 없을 때만. 이벤트(edited)·알림은 남기지 않는다(N3b 알림 폭주 방지), revision 도 올리지 않는다.
begin;
set local lock_timeout='3s'; set local statement_timeout='30s';
do $$ begin
  if to_regclass('public.store_order_lines') is null or to_regclass('public.store_orders') is null
    or to_regprocedure('public.cx157_order_lock_reason(uuid,uuid,text)') is null then raise exception 'cc29_05_dependencies_required'; end if;
  if to_regprocedure('public.set_store_order_line_requests_v1(uuid,uuid,uuid,integer,jsonb)') is not null then raise exception 'cc29_05_already_applied'; end if;
end $$;

alter table public.store_order_lines
  add column memo_source text,
  add constraint store_order_lines_memo_source_check check (memo_source is null or memo_source = 'store');

create function public.set_store_order_line_requests_v1(
  p_company uuid, p_store_account_id uuid, p_order_id uuid, p_expected_revision integer, p_requests jsonb
) returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  o public.store_orders%rowtype; v_policy text; v_reason text; r jsonb; v_text text; v_kind text;
  v_updated integer := 0; v_skipped integer := 0; v_hit integer;
begin
  if p_requests is null or jsonb_typeof(p_requests) <> 'array' or jsonb_array_length(p_requests) > 200 then raise exception 'line_requests_invalid'; end if;
  select * into o from public.store_orders where company_id = p_company and id = p_order_id for update;
  if not found or o.store_account_id is distinct from p_store_account_id then raise exception 'order_not_found'; end if;
  if o.revision is distinct from p_expected_revision then raise exception 'order_revision_conflict'; end if;
  select coalesce(s.reconfirm_policy, 'reopen') into v_policy from (select 1) x left join public.store_order_settings s on s.company_id = p_company;
  v_reason := public.cx157_order_lock_reason(p_company, p_order_id, coalesce(v_policy, 'reopen'));
  if v_reason is not null then raise exception 'order_locked_%', v_reason; end if;

  for r in select * from jsonb_array_elements(p_requests) loop
    v_text := nullif(btrim(coalesce(r->>'memo', '')), '');
    v_kind := coalesce(nullif(r->>'kind', ''), 'product');
    if v_text is not null and (char_length(v_text) > 50 or v_kind not in ('product','packing','delivery','complaint')) then raise exception 'line_request_invalid'; end if;
    -- 고객사가 직접 고친 메모(memo_edited_by_user_id)는 매장이 덮어쓰지 않는다.
    update public.store_order_lines l
       set line_memo = v_text, memo_kind = case when v_text is null then null else v_kind end,
           memo_tags = case when v_text is null then null else l.memo_tags end,
           memo_source = case when v_text is null then null else 'store' end
     where l.company_id = p_company and l.order_id = p_order_id
       and l.product_id = (r->>'productId')::uuid and l.promotion_id is not distinct from nullif(r->>'promotionId', '')::uuid
       and l.memo_edited_by_user_id is null;
    get diagnostics v_hit = row_count;
    if v_hit > 0 then v_updated := v_updated + v_hit;
    elsif exists(select 1 from public.store_order_lines l where l.company_id = p_company and l.order_id = p_order_id
        and l.product_id = (r->>'productId')::uuid and l.promotion_id is not distinct from nullif(r->>'promotionId', '')::uuid) then v_skipped := v_skipped + 1;
    else raise exception 'order_line_not_found'; end if;
  end loop;
  return jsonb_build_object('orderId', o.id, 'revision', o.revision, 'updated', v_updated, 'skippedCompanyEdited', v_skipped);
end $$;
revoke all on function public.set_store_order_line_requests_v1(uuid,uuid,uuid,integer,jsonb) from public, anon, authenticated;
grant execute on function public.set_store_order_line_requests_v1(uuid,uuid,uuid,integer,jsonb) to service_role;
commit;
