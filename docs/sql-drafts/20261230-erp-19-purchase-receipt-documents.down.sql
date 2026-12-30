-- ERP-19 되돌리기: RPC 삭제 + E2 트리거 함수를 운영 원본(2026-12-30 pg_get_functiondef)과 똑같이 복구.
-- 이미 만들어진 자동 전표는 지우지 않는다(원장·재고 이력은 append-only). 필요하면 화면/cancel_business_document로 취소.
begin;
set local lock_timeout = '5s';

drop function if exists public.post_purchase_receipt_documents(uuid, date, date, text);
drop index if exists public.partner_ledger_entries_source_document_idx;
drop index if exists public.business_documents_original_document_idx;

CREATE OR REPLACE FUNCTION public.record_purchase_document_costs()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare v_products uuid[] := '{}'; v_changed integer := 0;
begin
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

commit;
