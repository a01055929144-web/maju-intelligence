create role service_role;
create role anon;
create role authenticated;
create table companies(id uuid primary key,name text);
create table app_users(id uuid primary key,name text,role text,status text);
create table admin_audit_logs(actor_user_id uuid,company_id uuid,action text,target_type text,target_id uuid,metadata jsonb);
create table store_orders(company_id uuid);
create table pricing_document_versions(company_id uuid);
create table store_accounts(company_id uuid);
-- Before up load cancel_business_document through its first $$; from supabase/migrations/20261016200000_erp_phase_1b_v2.sql after this fixture.
create table business_documents(company_id uuid,id uuid default gen_random_uuid(),document_type text default 'purchase',source_type text default 'upload',source_key text,status text default 'confirmed',tax_invoice_locked_at timestamptz,original_document_id uuid,customer_id uuid,supplier_id uuid default gen_random_uuid(),partner_name_snapshot text,total_amount bigint,cancelled_by_user_id uuid,cancelled_by_name text,cancelled_at timestamptz,updated_at timestamptz,primary key(company_id,id));
create table business_document_payment_allocations(company_id uuid,document_id uuid);
create table tax_invoice_documents(company_id uuid,document_id uuid);
create table business_document_events(company_id uuid,document_id uuid,event_type text,from_customer_id uuid,from_supplier_id uuid,from_partner_name text,before_total bigint,after_total bigint,reason text,actor_user_id uuid,actor_name text);
create table partner_ledger_entries(id uuid default gen_random_uuid(),company_id uuid,partner_type text,customer_id uuid,supplier_id uuid,entry_date date,entry_type text,amount bigint,supply_amount bigint,tax_amount bigint,source_document_id uuid,idempotency_key text,reverses_entry_id uuid,memo text,created_by_user_id uuid,created_by_name text,unique(company_id,idempotency_key));
create table inventory_movements(company_id uuid,source_document_id uuid,product_catalog_id uuid,quantity_delta numeric,value_delta numeric);
create table inventory_document_positions(company_id uuid,source_document_id uuid,product_catalog_id uuid,applied_base_quantity numeric,applied_value numeric);
-- Synthetic inventory adapter; use the real ERP cancellation function from 20261016200000_erp_phase_1b_v2.sql.
create function synthetic_reverse() returns trigger language plpgsql as $$
begin
 insert into public.inventory_movements select company_id,source_document_id,product_catalog_id,-applied_base_quantity,-applied_value from public.inventory_document_positions where company_id=new.company_id and source_document_id=new.id;
 update public.inventory_document_positions set applied_base_quantity=0,applied_value=0 where company_id=new.company_id and source_document_id=new.id;
 return new;
end $$;
create trigger synthetic_reverse after update of status on business_documents for each row when (new.status='cancelled') execute function synthetic_reverse();
create function synthetic_immutable() returns trigger language plpgsql as $$ begin raise exception 'immutable'; end $$;
create trigger immutable before update or delete on partner_ledger_entries for each row execute function synthetic_immutable();
create trigger immutable before update or delete on inventory_movements for each row execute function synthetic_immutable();

create table product_catalog(company_id uuid,id uuid,purchase_price numeric,purchase_price_date date);
create table price_recalc_runs(company_id uuid,id uuid default gen_random_uuid(),primary key(company_id,id));
create table price_recalc_changes(company_id uuid,run_id uuid,foreign key(company_id,run_id) references price_recalc_runs);
create table purchase_cost_date_batches_v2(company_id uuid,id uuid,recalc_run_id uuid,primary key(company_id,id),foreign key(company_id,recalc_run_id) references price_recalc_runs);
create table purchase_cost_batches(company_id uuid,price_run_id uuid,foreign key(company_id,price_run_id) references price_recalc_runs);
create table purchase_receipt_lines(company_id uuid,id uuid,purchase_cost_date_batch_id uuid,primary key(company_id,id),foreign key(company_id,purchase_cost_date_batch_id) references purchase_cost_date_batches_v2);
create table purchase_receipt_line_overrides(company_id uuid,receipt_line_id uuid,foreign key(company_id,receipt_line_id) references purchase_receipt_lines);
create table purchase_receipt_correction_events(company_id uuid,receipt_line_id uuid,foreign key(company_id,receipt_line_id) references purchase_receipt_lines);
create table supplier_product_cost_history(company_id uuid,receipt_line_id uuid,foreign key(company_id,receipt_line_id) references purchase_receipt_lines);
create table purchase_cost_import_pending_rows(company_id uuid,resolved_batch_id uuid,foreign key(company_id,resolved_batch_id) references purchase_cost_date_batches_v2);
