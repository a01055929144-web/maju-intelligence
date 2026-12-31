-- DBA only. Set erp01.restore_id locally before running; backup retained for audit.
begin;
do $$
declare b public.erp01_backups; k text; cols text;
begin
 select * into strict b from public.erp01_backups where id=current_setting('erp01.restore_id')::uuid and expires_at>clock_timestamp() for update;
 lock table public.inventory_document_positions, public.inventory_movements, public.partner_ledger_entries, public.business_document_lines, public.business_documents, public.inventory_balances, public.price_recalc_changes, public.pricing_items, public.purchase_cost_import_pending_rows, public.purchase_receipt_line_overrides, public.purchase_receipt_correction_events, public.purchase_receipt_lines, public.purchase_cost_date_batches_v2, public.product_price_observations, public.supplier_product_cost_history, public.product_unit_conversions, public.supplier_product_matches, public.supplier_products, public.product_catalog_imports, public.product_master_imports, public.product_catalog, public.product_code_counters, public.store_order_lines, public.delivery_event_items, public.sales_quote_items, public.customer_price_agreements, public.inventory_stocktakes, public.business_document_payment_allocations, public.tax_invoice_documents in access exclusive mode;
 if exists(select from jsonb_each_text(public.erp01_preview(b.company_id)) where value::bigint<>0) then raise exception 'not empty'; end if;
 alter table public.business_document_lines disable trigger business_document_lines_guard_trg;
 foreach k in array array['product_code_counters','product_catalog','product_master_imports','product_catalog_imports','supplier_products','supplier_product_matches','product_unit_conversions','supplier_product_cost_history','product_price_observations','purchase_cost_date_batches_v2','purchase_receipt_lines','purchase_receipt_correction_events','purchase_receipt_line_overrides','purchase_cost_import_pending_rows','pricing_items','price_recalc_changes','inventory_balances','business_documents','business_document_lines','partner_ledger_entries','inventory_movements','inventory_document_positions'] loop
   select string_agg(quote_ident(attname),',' order by attnum) into cols from pg_attribute where attrelid=format('public.%I',k)::regclass and attnum>0 and not attisdropped and attgenerated='';
   execute format('insert into public.%I (%s) overriding system value select %s from jsonb_populate_recordset(null::public.%I,$1) where company_id=$2',k,cols,cols,k) using b.payload->k,b.company_id;
 end loop;
 alter table public.business_document_lines enable trigger business_document_lines_guard_trg;
end $$;
commit;
