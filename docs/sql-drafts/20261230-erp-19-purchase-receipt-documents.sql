-- ERP-19 매입 업로드 → 매입 전표(입고) 자동 생성 — 운영 DB 적용 초안 (2026-12-30)
-- 운영 적용 완료 2026-12-30 17:5x KST (대표 승인, 기록 docs/work-orders/db-approval/erp-19-purchase-receipt-documents.md). PG17 테스트: 20261230-erp-19-purchase-receipt-documents.pg17.test.sql
-- 되돌리기: 20261230-erp-19-purchase-receipt-documents.down.sql
--
-- 무엇을 바꾸나
-- 1) record_purchase_document_costs (E2 트리거 함수): 첫 줄에 가드 1줄 추가.
--    source_type='upload' 이고 source_key가 'purchase-receipt:'로 시작하는 전표(= 이 RPC가 만든 전표)는
--    원가 줄(purchase_receipt_lines source='purchase_document') 기록과 매입가 갱신을 건너뛴다.
--    이유: 업로드가 이미 같은 줄을 source='upload'로 저장하고 매입가를 반영했다. 나머지 본문은 운영과 한 글자도 같다.
-- 2) post_purchase_receipt_documents(p_company, p_from, p_to, p_actor_name) 신설 (service_role 전용).
--    기간 안 업로드 줄을 입고일×매입처로 묶어 매입 전표를 만들고 confirm_business_document로 확정한다.
--    확정 → 매입처 원장(partner_ledger_entries), 상태 변경 트리거 → 재고(inventory_movements/balances).
--    같은 기간을 다시 부르면 이전 자동 전표를 cancel_business_document로 취소(원장 역분개·재고 되돌림) 후 새로 만든다.
-- 3) 인덱스 2개(재반영 시 취소 경로 속도). 데이터 변경 없음. 적용 후 실제 전표 생성은 Node 호출(기능 플래그 기본 OFF)로만 일어난다.

begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 0) 재반영(취소) 경로 인덱스: cancel_business_document·cx64 가드가 원장 source_document_id 와
--    반품 original_document_id 로 찾는데 운영에 인덱스가 없다. 지금은 표가 작아(전표 8·원장 4행) 즉시 끝난다.
create index if not exists partner_ledger_entries_source_document_idx
  on public.partner_ledger_entries (company_id, source_document_id) where source_document_id is not null;
create index if not exists business_documents_original_document_idx
  on public.business_documents (company_id, original_document_id) where original_document_id is not null;

-- 1) E2 트리거 함수 가드
CREATE OR REPLACE FUNCTION public.record_purchase_document_costs()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare v_products uuid[] := '{}'; v_changed integer := 0;
begin
  -- ERP-19: 매입 업로드에서 만든 전표는 원가 줄·매입가를 이미 업로드가 기록했으므로 건너뛴다.
  if new.source_type = 'upload' and coalesce(new.source_key, '') like 'purchase-receipt:%' then return new; end if;
  if old.status = 'confirmed' and (new.status = 'cancelled' or (new.status = 'confirmed' and new.revision > old.revision)) then
    with inv as (
      update public.purchase_receipt_lines set invalidated_at = now(),
        invalidated_reason = case when new.status = 'cancelled' then 'cancel' else 'revise' end
      where company_id = new.company_id and business_document_id = new.id and invalidated_at is null
      returning product_catalog_id)
    select coalesce(array_agg(distinct product_catalog_id), '{}') into v_products from inv;
  end if;
  if new.status = 'confirmed' and (old.status = 'draft' or new.revision > old.revision) then
    with ins as (
      insert into public.purchase_receipt_lines(
        company_id, receipt_date, dedupe_key, line_key, product_catalog_id, supplier_name, erp_code,
        product_name, spec, unit, quantity, unit_price, price_includes_vat, tax_type, unit_cost_ex_vat,
        supply_amount, vat_amount, total_amount, file_name, source_row_number, raw_values, created_by_name,
        source, business_document_id, hold_reason)
      select new.company_id, new.document_date, 'doc:' || new.id || ':' || new.revision || ':' || l.sort_order,
        x.product_id::text, x.product_id, new.partner_name_snapshot, l.product_code_snapshot,
        l.product_name_snapshot, l.specification_snapshot, l.unit_snapshot, l.quantity, l.unit_price, false,
        l.tax_type_snapshot, l.unit_price, l.supply_amount, l.tax_amount, l.total_amount, new.document_number,
        l.sort_order, '[]'::jsonb, coalesce(new.last_revised_by_name, new.confirmed_by_name),
        'purchase_document', new.id,
        case when pc.purchase_price > 0
              and abs((l.unit_price - pc.purchase_price) / pc.purchase_price * 100) >= public.purchase_variance_hold_percent()
             then 'variance_check' end
      from public.resolve_purchase_document_lines(new.company_id, new.id) x
      join public.business_document_lines l on l.company_id = new.company_id and l.id = x.line_id
      join public.product_catalog pc on pc.company_id = new.company_id and pc.id = x.product_id
      where x.reason is null
      returning product_catalog_id)
    select v_products || coalesce(array_agg(distinct product_catalog_id), '{}') into v_products from ins;
  end if;
  if cardinality(v_products) > 0 then
    v_changed := public.refresh_purchase_price_from_receipts(new.company_id, v_products);
    if v_changed > 0 then perform public.pricing_p0_command(new.company_id, '{"action":"recalculate"}'::jsonb); end if;
  end if;
  return new;
end $function$;

-- 2) 업로드 → 매입 전표 RPC
create or replace function public.post_purchase_receipt_documents(
  p_company uuid, p_from date, p_to date, p_actor_name text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  c_max_lines constant integer := 500;
  c_sample_limit constant integer := 10;
  v_actor text := coalesce(nullif(btrim(p_actor_name), ''), '매입 업로드');
  v_doc record;
  v_grp record;
  v_supplier public.product_suppliers%rowtype;
  v_blocked text[] := '{}';
  v_lines jsonb;
  v_valid integer;
  v_parts integer;
  v_part_total numeric;
  v_tax_skip integer;
  v_match_skip integer;
  v_rev integer;
  v_prefix text;
  v_doc_id uuid;
  v_created integer := 0;
  v_cancelled integer := 0;
  v_drafts_deleted integer := 0;
  v_lines_posted integer := 0;
  v_inventory_pending integer := 0;
  v_unmapped integer := 0;
  v_tax_unknown integer := 0;
  v_locked integer := 0;
  v_no_match integer := 0;
  v_zero_amount integer := 0;
  v_samples jsonb := jsonb_build_object(
    'unmapped_supplier', '[]'::jsonb, 'tax_unknown', '[]'::jsonb, 'locked', '[]'::jsonb,
    'no_match', '[]'::jsonb, 'zero_amount', '[]'::jsonb);
  v_result jsonb;
begin
  if p_company is null or p_from is null or p_to is null then
    raise exception 'company and date range are required';
  end if;
  if p_to < p_from then raise exception 'date range is reversed'; end if;
  if p_to - p_from > 6 then raise exception 'date range is limited to 7 days per call'; end if;

  perform set_config('lock_timeout', '3s', true);
  -- 같은 회사 재반영이 동시에 돌면 같은 묶음을 두 번 만들 수 있으므로 회사 단위로 줄 세운다.
  perform pg_advisory_xact_lock(hashtextextended('erp19:purchase-receipt-documents:' || p_company::text, 0));

  -- 1) 이전에 만든 업로드 전표 중 되돌릴 수 없는 묶음(세금계산서·결제 연결·반품)을 먼저 찾는다.
  for v_doc in
    select d.id, d.document_date, d.supplier_id, d.partner_name_snapshot
    from public.business_documents d
    where d.company_id = p_company and d.document_type = 'purchase' and d.source_type = 'upload'
      and d.source_key like 'purchase-receipt:%' and d.status in ('draft', 'confirmed')
      and d.document_date between p_from and p_to
      and (d.tax_invoice_locked_at is not null
        or exists (select 1 from public.tax_invoice_documents t where t.company_id = d.company_id and t.document_id = d.id)
        or exists (select 1 from public.business_document_payment_allocations a where a.company_id = d.company_id and a.document_id = d.id)
        or exists (select 1 from public.business_documents r where r.company_id = d.company_id and r.original_document_id = d.id and r.status = 'confirmed'))
    order by d.document_date, d.id
  loop
    if not (v_doc.document_date || ':' || v_doc.supplier_id = any(v_blocked)) then
      v_blocked := v_blocked || (v_doc.document_date || ':' || v_doc.supplier_id);
      v_locked := v_locked + 1;
      if jsonb_array_length(v_samples->'locked') < c_sample_limit then
        v_samples := jsonb_set(v_samples, '{locked}', (v_samples->'locked') ||
          jsonb_build_object('date', v_doc.document_date, 'supplier', v_doc.partner_name_snapshot));
      end if;
    end if;
  end loop;

  -- 2) 나머지 이전 업로드 전표는 취소(확정분: 원장 역분개 + 재고 되돌림) 또는 삭제(임시분)한다.
  for v_doc in
    select d.id, d.status
    from public.business_documents d
    where d.company_id = p_company and d.document_type = 'purchase' and d.source_type = 'upload'
      and d.source_key like 'purchase-receipt:%' and d.status in ('draft', 'confirmed')
      and d.document_date between p_from and p_to
      and not ((d.document_date || ':' || d.supplier_id) = any(v_blocked))
    order by d.document_date, d.id
    for update
  loop
    if v_doc.status = 'confirmed' then
      perform public.cancel_business_document(p_company, v_doc.id, null, v_actor, '매입 업로드 재반영');
      v_cancelled := v_cancelled + 1;
    else
      delete from public.business_document_lines where company_id = p_company and document_id = v_doc.id;
      delete from public.business_documents where company_id = p_company and id = v_doc.id;
      v_drafts_deleted := v_drafts_deleted + 1;
    end if;
  end loop;

  -- 3) 입고일 × 매입처 묶음마다 전표를 새로 만든다.
  for v_grp in
    select r.receipt_date, coalesce(btrim(r.supplier_name), '') as supplier_name
    from public.purchase_receipt_lines r
    where r.company_id = p_company and r.receipt_date between p_from and p_to
      and r.source = 'upload' and r.invalidated_at is null
      and r.quantity > 0 and r.product_catalog_id is not null
    group by 1, 2
    order by 1, 2
  loop
    -- 매입처: 이름이 같은 곳을 먼저, 없으면 별칭이 하나로만 맞는 곳.
    v_supplier := null;
    if v_grp.supplier_name <> '' then
      select s.* into v_supplier from public.product_suppliers s
      where s.company_id = p_company and btrim(s.name) = v_grp.supplier_name
      order by s.is_active desc, s.id limit 1;
      if v_supplier.id is null then
        select s.* into v_supplier from public.product_suppliers s
        where s.company_id = p_company
          and exists (select 1 from unnest(s.aliases) a where btrim(a) = v_grp.supplier_name)
          and (select count(*) from public.product_suppliers s2
               where s2.company_id = p_company
                 and exists (select 1 from unnest(s2.aliases) a2 where btrim(a2) = v_grp.supplier_name)) = 1;
      end if;
    end if;
    if v_supplier.id is null then
      v_unmapped := v_unmapped + 1;
      if jsonb_array_length(v_samples->'unmapped_supplier') < c_sample_limit then
        v_samples := jsonb_set(v_samples, '{unmapped_supplier}', (v_samples->'unmapped_supplier') ||
          jsonb_build_object('date', v_grp.receipt_date, 'supplier', v_grp.supplier_name));
      end if;
      continue;
    end if;
    if (v_grp.receipt_date || ':' || v_supplier.id) = any(v_blocked) then
      continue;  -- 이미 locked로 셌다.
    end if;

    -- 줄 해석: 단위(빈칸이면 마스터 판매단위), 과세(마스터 우선, 없으면 업로드 값, 둘 다 없으면 제외),
    -- 매입처 상품(같은 매입처의 확정 연결 우선, 없으면 그 상품의 다른 확정 연결).
    with src as (
      select r.id, r.source_row_number, r.erp_code, r.product_name, r.spec, r.quantity,
             round(r.unit_price)::bigint as unit_price, r.price_includes_vat,
             coalesce(nullif(btrim(r.unit), ''), nullif(btrim(pc.sales_unit), ''), 'EA') as unit,
             coalesce(nullif(pc.tax_type, ''), nullif(r.tax_type, '')) as tax_type,
             spm.supplier_product_id
      from public.purchase_receipt_lines r
      join public.product_catalog pc on pc.company_id = r.company_id and pc.id = r.product_catalog_id
      left join lateral (
        select m.supplier_product_id
        from public.supplier_product_matches m
        join public.supplier_products sp on sp.company_id = m.company_id and sp.id = m.supplier_product_id
        where m.company_id = r.company_id and m.product_catalog_id = r.product_catalog_id
          and m.match_status = 'confirmed'
        order by (sp.supplier_id = v_supplier.id) desc, sp.is_active desc, m.confirmed_at desc nulls last, m.id
        limit 1
      ) spm on true
      where r.company_id = p_company and r.receipt_date = v_grp.receipt_date
        and coalesce(btrim(r.supplier_name), '') = v_grp.supplier_name
        and r.source = 'upload' and r.invalidated_at is null
        and r.quantity > 0 and r.product_catalog_id is not null
    )
    select
      coalesce(jsonb_agg(jsonb_build_object(
          'code', src.erp_code, 'name', src.product_name, 'spec', src.spec, 'unit', src.unit,
          'tax', src.tax_type, 'qty', src.quantity, 'price', src.unit_price,
          'vat', src.price_includes_vat, 'sp', src.supplier_product_id)
        order by src.source_row_number nulls last, src.id)
        filter (where src.tax_type in ('taxable', 'exempt') and src.supplier_product_id is not null), '[]'::jsonb),
      count(*) filter (where src.tax_type is null or src.tax_type not in ('taxable', 'exempt')),
      count(*) filter (where src.tax_type in ('taxable', 'exempt') and src.supplier_product_id is null)
    into v_lines, v_tax_skip, v_match_skip
    from src;

    if v_tax_skip > 0 then
      v_tax_unknown := v_tax_unknown + v_tax_skip;
      if jsonb_array_length(v_samples->'tax_unknown') < c_sample_limit then
        v_samples := jsonb_set(v_samples, '{tax_unknown}', (v_samples->'tax_unknown') ||
          jsonb_build_object('date', v_grp.receipt_date, 'supplier', v_supplier.name, 'lines', v_tax_skip));
      end if;
    end if;
    if v_match_skip > 0 then
      v_no_match := v_no_match + v_match_skip;
      if jsonb_array_length(v_samples->'no_match') < c_sample_limit then
        v_samples := jsonb_set(v_samples, '{no_match}', (v_samples->'no_match') ||
          jsonb_build_object('date', v_grp.receipt_date, 'supplier', v_supplier.name, 'lines', v_match_skip));
      end if;
    end if;

    v_valid := jsonb_array_length(v_lines);
    if v_valid = 0 then continue; end if;

    v_prefix := 'purchase-receipt:' || v_grp.receipt_date || ':' || v_supplier.id;
    -- 원본 고유 키(company, source_type, source_key)는 취소 전표에도 남으므로 재반영마다 회차를 올린다.
    select count(*) + 1 into v_rev from public.business_documents
    where company_id = p_company and source_type = 'upload' and source_key like v_prefix || ':%';
    v_parts := ceil(v_valid::numeric / c_max_lines)::integer;

    for v_part in 1..v_parts loop
      select coalesce(sum(round((e.value->>'qty')::numeric * (e.value->>'price')::bigint)), 0) into v_part_total
      from jsonb_array_elements(v_lines) with ordinality e(value, ord)
      where e.ord > (v_part - 1) * c_max_lines and e.ord <= v_part * c_max_lines;
      if v_part_total <= 0 then
        v_zero_amount := v_zero_amount + 1;
        if jsonb_array_length(v_samples->'zero_amount') < c_sample_limit then
          v_samples := jsonb_set(v_samples, '{zero_amount}', (v_samples->'zero_amount') ||
            jsonb_build_object('date', v_grp.receipt_date, 'supplier', v_supplier.name));
        end if;
        continue;
      end if;

      insert into public.business_documents(
        company_id, document_type, document_number, document_date, status, supplier_id,
        partner_name_snapshot, partner_business_number_snapshot, partner_representative_snapshot,
        partner_address_snapshot, partner_contact_snapshot, source_type, source_key, memo, created_by_name
      ) values (
        p_company, 'purchase', public.next_erp_number(p_company, 'purchase', v_grp.receipt_date),
        v_grp.receipt_date, 'draft', v_supplier.id,
        v_supplier.name, v_supplier.business_number, v_supplier.representative_name,
        nullif(btrim(concat_ws(' ', v_supplier.address, v_supplier.address_detail)), ''), v_supplier.contact_phone,
        'upload', v_prefix || ':r' || v_rev || ':p' || v_part,
        '매입 업로드 자동 전표' || case when v_parts > 1 then ' (' || v_part || '/' || v_parts || ')' else '' end,
        v_actor
      ) returning id into v_doc_id;

      insert into public.business_document_lines(
        company_id, document_id, sort_order, product_catalog_id, supplier_product_id,
        product_code_snapshot, product_name_snapshot, specification_snapshot, unit_snapshot,
        tax_type_snapshot, quantity, unit_price, price_includes_tax_snapshot)
      select p_company, v_doc_id, (e.ord - (v_part - 1) * c_max_lines - 1)::integer, null,
             (e.value->>'sp')::uuid, nullif(btrim(e.value->>'code'), ''),
             coalesce(nullif(btrim(e.value->>'name'), ''), '(이름 없음)'), nullif(btrim(e.value->>'spec'), ''),
             e.value->>'unit', e.value->>'tax', (e.value->>'qty')::numeric, (e.value->>'price')::bigint,
             coalesce((e.value->>'vat')::boolean, false)
      from jsonb_array_elements(v_lines) with ordinality e(value, ord)
      where e.ord > (v_part - 1) * c_max_lines and e.ord <= v_part * c_max_lines
      order by e.ord;

      perform public.confirm_business_document(p_company, v_doc_id, null, v_actor);
      v_created := v_created + 1;
      v_lines_posted := v_lines_posted + least(c_max_lines, v_valid - (v_part - 1) * c_max_lines);

      select v_inventory_pending + count(*) into v_inventory_pending
      from public.inventory_resolve_document_lines(p_company, v_doc_id) x
      where x.resolve_status <> 'ok';
    end loop;
  end loop;

  v_result := jsonb_build_object(
    'from', p_from, 'to', p_to,
    'documents_created', v_created,
    'documents_cancelled', v_cancelled,
    'drafts_deleted', v_drafts_deleted,
    'lines_posted', v_lines_posted,
    'inventory_pending_lines', v_inventory_pending,
    'skipped', jsonb_build_object(
      'unmapped_supplier', v_unmapped, 'tax_unknown', v_tax_unknown, 'locked', v_locked,
      'no_match', v_no_match, 'zero_amount', v_zero_amount),
    'samples', v_samples);

  insert into public.admin_audit_logs(company_id, action, target_type, target_id, metadata)
  values (p_company, 'purchase_documents_posted', 'purchase_receipt_documents', null,
          v_result || jsonb_build_object('actor_name', v_actor));
  return v_result;
end;
$$;

revoke all on function public.post_purchase_receipt_documents(uuid, date, date, text) from public, anon, authenticated;
grant execute on function public.post_purchase_receipt_documents(uuid, date, date, text) to service_role;

comment on function public.post_purchase_receipt_documents(uuid, date, date, text) is
  'ERP-19: 매입 업로드(purchase_receipt_lines, source=upload)를 입고일×매입처 매입 전표로 확정한다. 같은 기간을 다시 부르면 이전 자동 전표를 취소하고 새로 만든다. service_role 전용, 한 번에 최대 7일.';

commit;
