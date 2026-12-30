-- ERP-01/02 review only. Disabled until approved. Admin server verifies session, allowlist and company name.
begin;
create table public.erp01_backups(id uuid primary key default gen_random_uuid(),company_id uuid not null unique,
 created_at timestamptz not null default clock_timestamp(),expires_at timestamptz not null default clock_timestamp()+interval '168 hours',
 payload jsonb not null);
alter table public.erp01_backups enable row level security;
revoke all on public.erp01_backups from public,anon,authenticated,service_role;
create function public.erp01_preview(p_company uuid) returns jsonb language sql stable security definer set search_path=pg_catalog,pg_temp as $$
 select jsonb_build_object(
 'inventory_document_positions',(select count(*) from public.inventory_document_positions where company_id=p_company),
 'inventory_movements',(select count(*) from public.inventory_movements where company_id=p_company),
 'partner_ledger_entries',(select count(*) from public.partner_ledger_entries where company_id=p_company),
 'business_document_lines',(select count(*) from public.business_document_lines where company_id=p_company),
 'business_documents',(select count(*) from public.business_documents where company_id=p_company),
 'inventory_balances',(select count(*) from public.inventory_balances where company_id=p_company),
 'price_recalc_changes',(select count(*) from public.price_recalc_changes where company_id=p_company),
 'pricing_items',(select count(*) from public.pricing_items where company_id=p_company),
 'purchase_cost_import_pending_rows',(select count(*) from public.purchase_cost_import_pending_rows where company_id=p_company),
 'purchase_receipt_line_overrides',(select count(*) from public.purchase_receipt_line_overrides where company_id=p_company),
 'purchase_receipt_correction_events',(select count(*) from public.purchase_receipt_correction_events where company_id=p_company),
 'purchase_receipt_lines',(select count(*) from public.purchase_receipt_lines where company_id=p_company),
 'purchase_cost_date_batches_v2',(select count(*) from public.purchase_cost_date_batches_v2 where company_id=p_company),
 'product_price_observations',(select count(*) from public.product_price_observations where company_id=p_company),
 'supplier_product_cost_history',(select count(*) from public.supplier_product_cost_history where company_id=p_company),
 'supplier_product_matches',(select count(*) from public.supplier_product_matches where company_id=p_company),
 'supplier_products',(select count(*) from public.supplier_products where company_id=p_company),
 'product_catalog_imports',(select count(*) from public.product_catalog_imports where company_id=p_company),
 'product_master_imports',(select count(*) from public.product_master_imports where company_id=p_company),
 'product_unit_conversions',(select count(*) from public.product_unit_conversions where company_id=p_company),
 'product_catalog',(select count(*) from public.product_catalog where company_id=p_company),
 'product_code_counters',(select count(*) from public.product_code_counters where company_id=p_company),
 'store_order_lines',(select count(*) from public.store_order_lines where company_id=p_company),
 'delivery_event_items',(select count(*) from public.delivery_event_items where company_id=p_company),
 'sales_quote_items',(select count(*) from public.sales_quote_items where company_id=p_company),
 'customer_price_agreements',(select count(*) from public.customer_price_agreements where company_id=p_company),
 'inventory_stocktakes',(select count(*) from public.inventory_stocktakes where company_id=p_company),
 'business_document_payment_allocations',(select count(*) from public.business_document_payment_allocations where company_id=p_company),
 'tax_invoice_documents',(select count(*) from public.tax_invoice_documents where company_id=p_company)
 ,'other_docs',(select count(*) from public.business_documents where company_id=p_company and
 (source_type='upload' and source_key like 'purchase-receipt:%' and document_type='purchase' and status='confirmed' and tax_invoice_locked_at is null) is not true),
 'other_moves',(select count(*) from public.inventory_movements where company_id=p_company and not exists(select from public.business_documents d where d.company_id=p_company and d.id=source_document_id)),
 'other_entries',(select count(*) from public.partner_ledger_entries where company_id=p_company and (partner_type is distinct from 'supplier' or entry_type is distinct from 'purchase' or not exists(select from public.business_documents d where d.company_id=p_company and d.id=source_document_id))))
$$;
create function public.reset_company_pre_use_v1(p_company uuid,p_confirm_name text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp set lock_timeout='2s' as $$
declare
 dep record; linked boolean;
 counts jsonb; payload jsonb:='{}'; k text; rows_json jsonb; bid uuid;
begin
 if current_setting('transaction_isolation')<>'read committed' or not exists(select from public.companies where id=p_company and name=p_confirm_name and btrim(name)<>'' for update) then raise exception 'company mismatch'; end if;
 lock table public.inventory_document_positions, public.inventory_movements, public.partner_ledger_entries, public.business_document_lines, public.business_documents, public.inventory_balances, public.price_recalc_changes, public.pricing_items, public.purchase_cost_import_pending_rows, public.purchase_receipt_line_overrides, public.purchase_receipt_correction_events, public.purchase_receipt_lines, public.purchase_cost_date_batches_v2, public.product_price_observations, public.supplier_product_cost_history, public.product_unit_conversions, public.supplier_product_matches, public.supplier_products, public.product_catalog_imports, public.product_master_imports, public.product_catalog, public.product_code_counters, public.business_document_events, public.store_order_lines, public.delivery_event_items, public.sales_quote_items, public.customer_price_agreements, public.inventory_stocktakes, public.business_document_payment_allocations, public.tax_invoice_documents in access exclusive mode;
 if exists(select from pg_trigger where tgrelid in ('public.inventory_movements'::regclass,'public.partner_ledger_entries'::regclass,'public.business_documents'::regclass,'public.business_document_lines'::regclass)
   and tgname in ('inventory_movements_append_only','partner_ledger_entries_append_only_trg','business_documents_guard_trg','business_document_lines_guard_trg') and tgenabled<>'O') then raise exception 'guard mode'; end if;
 if exists(select from public.purchase_receipt_lines where company_id=p_company and business_document_id is not null) then raise exception 'linked receipt'; end if;
 if (clock_timestamp() at time zone 'Asia/Seoul')::time >= time '06:00' and (clock_timestamp() at time zone 'Asia/Seoul')::time < time '07:30' then raise exception 'blocked window'; end if;
 for dep in
   select f.conrelid::regclass as child, f.confrelid::regclass as parent_table,
          string_agg(format('x.%I = y.%I',a.attname,b.attname),' and ' order by k.pos) as predicate
   from pg_constraint f
   cross join lateral unnest(f.conkey,f.confkey) with ordinality k(src,dst,pos)
   join pg_attribute a on a.attrelid=f.conrelid and a.attnum=k.src
   join pg_attribute b on b.attrelid=f.confrelid and b.attnum=k.dst
   where f.contype='f' and f.confrelid in (select ('public.'||kname)::regclass from unnest(array['inventory_document_positions','inventory_movements','partner_ledger_entries','business_document_lines','business_documents','inventory_balances','price_recalc_changes','pricing_items','purchase_cost_import_pending_rows','purchase_receipt_line_overrides','purchase_receipt_correction_events','purchase_receipt_lines','purchase_cost_date_batches_v2','product_price_observations','supplier_product_cost_history','product_unit_conversions','supplier_product_matches','supplier_products','product_catalog_imports','product_master_imports','product_catalog','product_code_counters']) kname)
     and f.conrelid not in (select ('public.'||kname)::regclass from unnest(array['inventory_document_positions','inventory_movements','partner_ledger_entries','business_document_lines','business_documents','inventory_balances','price_recalc_changes','pricing_items','purchase_cost_import_pending_rows','purchase_receipt_line_overrides','purchase_receipt_correction_events','purchase_receipt_lines','purchase_cost_date_batches_v2','product_price_observations','supplier_product_cost_history','product_unit_conversions','supplier_product_matches','supplier_products','product_catalog_imports','product_master_imports','product_catalog','product_code_counters']) kname)
     and f.confdeltype in ('c','n','d')
   group by f.oid,f.conrelid,f.confrelid order by f.conrelid,f.oid
 loop
   execute format('lock table %s in share mode',dep.child);
   execute format('select exists(select from %s x join %s y on %s where y.company_id=$1)',dep.child,dep.parent_table,dep.predicate) into linked using p_company;
   if linked then raise exception 'external reference'; end if;
 end loop;
 counts:=public.erp01_preview(p_company);
 if exists(select from jsonb_each_text(counts) where key=any(array['business_document_events','store_order_lines','delivery_event_items','sales_quote_items','customer_price_agreements','inventory_stocktakes','business_document_payment_allocations','tax_invoice_documents','other_docs','other_moves','other_entries']) and value::bigint>0) then raise exception 'company in use'; end if;
 if (counts->>'product_catalog')::int=0 and (counts->>'purchase_receipt_lines')::int=0 then raise exception 'empty'; end if;
 foreach k in array array['inventory_document_positions','inventory_movements','partner_ledger_entries','business_document_lines','business_documents','inventory_balances','price_recalc_changes','pricing_items','purchase_cost_import_pending_rows','purchase_receipt_line_overrides','purchase_receipt_correction_events','purchase_receipt_lines','purchase_cost_date_batches_v2','product_price_observations','supplier_product_cost_history','product_unit_conversions','supplier_product_matches','supplier_products','product_catalog_imports','product_master_imports','product_catalog','product_code_counters'] loop
   execute format('select coalesce(jsonb_agg(t),''[]'') from public.%I t where company_id=$1',k) into rows_json using p_company;
   payload:=payload||jsonb_build_object(k,rows_json);
 end loop;
 insert into public.erp01_backups(company_id,payload) values(p_company,payload) returning id into bid;
 alter table public.inventory_movements disable trigger inventory_movements_append_only;
 alter table public.partner_ledger_entries disable trigger partner_ledger_entries_append_only_trg;
 alter table public.business_documents disable trigger business_documents_guard_trg;
 alter table public.business_document_lines disable trigger business_document_lines_guard_trg;
 delete from public.inventory_document_positions where company_id=p_company;
 delete from public.inventory_movements where company_id=p_company;
 delete from public.partner_ledger_entries where company_id=p_company;
 delete from public.business_document_lines where company_id=p_company;
 delete from public.business_documents where company_id=p_company;
 delete from public.inventory_balances where company_id=p_company;
 delete from public.price_recalc_changes where company_id=p_company;
 delete from public.pricing_items where company_id=p_company;
 delete from public.purchase_cost_import_pending_rows where company_id=p_company;
 delete from public.purchase_receipt_line_overrides where company_id=p_company;
 delete from public.purchase_receipt_correction_events where company_id=p_company;
 delete from public.purchase_receipt_lines where company_id=p_company;
 delete from public.purchase_cost_date_batches_v2 where company_id=p_company;
 delete from public.product_price_observations where company_id=p_company;
 delete from public.supplier_product_cost_history where company_id=p_company;
 delete from public.product_unit_conversions where company_id=p_company;
 delete from public.supplier_product_matches where company_id=p_company;
 delete from public.supplier_products where company_id=p_company;
 delete from public.product_catalog_imports where company_id=p_company;
 delete from public.product_master_imports where company_id=p_company;
 delete from public.product_catalog where company_id=p_company;
 delete from public.product_code_counters where company_id=p_company;
 alter table public.inventory_movements enable trigger inventory_movements_append_only;
 alter table public.partner_ledger_entries enable trigger partner_ledger_entries_append_only_trg;
 alter table public.business_documents enable trigger business_documents_guard_trg;
 alter table public.business_document_lines enable trigger business_document_lines_guard_trg;
 return jsonb_build_object('backupId',bid,'counts',counts);
end $$;
revoke all on function public.erp01_preview(uuid),public.reset_company_pre_use_v1(uuid,text) from public,anon,authenticated;
grant execute on function public.erp01_preview(uuid),public.reset_company_pre_use_v1(uuid,text) to service_role;
commit;
