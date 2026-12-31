-- PG17 disposable only
do $$
declare c uuid:=gen_random_uuid(); o uuid:=gen_random_uuid(); d uuid:=gen_random_uuid(); k text; orig jsonb; other jsonb;
begin
 if current_setting('server_version_num')::int/10000<>17 then raise exception 'PG17 required'; end if;
 insert into companies values(c,'synthetic'),(o,'other');
 insert into business_documents values(c,d,'upload','purchase-receipt:synthetic','purchase','confirmed',null);
 insert into inventory_document_positions(company_id,source_document_id) values(c,d);
 insert into inventory_movements(company_id,source_document_id) values(c,d);
 insert into partner_ledger_entries(company_id,source_document_id) values(c,d);
 insert into business_document_lines(company_id,document_id) values(c,d);
 insert into inventory_balances(company_id) values(c),(o);
 insert into price_recalc_changes(company_id) values(c),(o);
 insert into pricing_items(company_id) values(c),(o);
 insert into purchase_cost_import_pending_rows(company_id) values(c),(o);
 insert into purchase_receipt_line_overrides(company_id) values(c),(o);
 insert into purchase_receipt_correction_events(company_id) values(c),(o);
 insert into purchase_receipt_lines(company_id) values(c),(o);
 insert into purchase_cost_date_batches_v2(company_id) values(c),(o);
 insert into product_price_observations(company_id) values(c),(o);
 insert into supplier_product_cost_history(company_id) values(c),(o);
 insert into supplier_product_matches(company_id) values(c),(o);
 insert into supplier_products(company_id) values(c),(o);
 insert into product_catalog_imports(company_id) values(c),(o);
 insert into product_master_imports(company_id) values(c),(o);
 insert into product_catalog(company_id) values(c),(o);
 insert into product_code_counters(company_id) values(c),(o);
 insert into product_unit_conversions select company_id,id,12 from product_catalog;
 insert into external_reference select company_id,id from product_catalog;
 begin
   perform reset_company_pre_use_v1(c,'synthetic');
   raise exception 'missing FK guard';
 exception when raise_exception then if sqlerrm<>'external reference' then raise; end if; end;
 if (select count(*) from external_reference)<>2 then raise exception 'foreign damage'; end if;
 delete from external_reference where company_id=c;
 orig:=erp01_preview(c); other:=erp01_preview(o);
 foreach k in array array['store_order_lines','delivery_event_items','sales_quote_items','customer_price_agreements','inventory_stocktakes','business_document_payment_allocations','tax_invoice_documents'] loop
   execute format('insert into public.%I(company_id) values($1)',k) using c;
   begin perform reset_company_pre_use_v1(c,'synthetic'); raise exception 'unguarded';
   exception when raise_exception then if sqlerrm<>'company in use' then raise; end if; end;
   execute format('delete from public.%I where company_id=$1',k) using c;
 end loop;
 if not (select relrowsecurity from pg_class where oid='public.erp01_backups'::regclass) or has_table_privilege('authenticated','erp01_backups','select') then raise exception 'acl'; end if;
 create temporary table proof as select md5(string_agg(to_jsonb(t)::text,',' order by t.id)) as digest from public.business_documents t;
 perform set_config('erp01.restore_id',reset_company_pre_use_v1(c,'synthetic')->>'backupId',false);
 if exists(select from jsonb_each_text(erp01_preview(c)) where value::int<>0) or erp01_preview(o)<>other then raise exception 'scope'; end if;
end $$;

\ir 20261230-erp-01-company-purchase-reset.down.sql
do $$
declare k text; rows_json jsonb; b public.erp01_backups;
begin
 if (select count(*) from product_unit_conversions where ratio=12)<>2 or (select count(*) from external_reference)<>1 then raise exception 'conversion mismatch'; end if;
 select * into strict b from public.erp01_backups;
 if (select digest from proof)<>(select md5(string_agg(to_jsonb(t)::text,',' order by t.id)) from public.business_documents t) then raise exception 'document mismatch'; end if;
 for k in select jsonb_object_keys(b.payload) loop
   execute format('select coalesce(jsonb_agg(t order by to_jsonb(t)::text),''[]'') from public.%I t where company_id=$1',k) into rows_json using b.company_id;
   if md5(rows_json::text)<>md5((select jsonb_agg(value order by value::text) from jsonb_array_elements(b.payload->k))::text) then raise exception 'md5 mismatch %',k; end if;
 end loop;
end $$;
