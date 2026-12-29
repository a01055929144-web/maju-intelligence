\set ON_ERROR_STOP on
\ir 20261105-purchase-receipt-corrections.sql
\ir 2026-11-18-cx89-purchase-history-edits.sql
-- Production receives these columns from E2, which also requires the unrelated ERP document schema.
alter table public.purchase_receipt_lines add column if not exists source text not null default 'upload',
  add column if not exists invalidated_reason text;
\ir 2026-11-17-purchase-date-replace.sql
\ir 2026-12-11-P1-purchase-import-recovery.sql
\ir 2026-12-12-purchase-import-recovery-save.sql

begin;
insert into public.companies(id) values ('ffffffff-0000-4000-8000-000000000001');
insert into public.product_catalog(id,company_id,purchase_product_name,purchase_price,purchase_price_date)
values ('ffffffff-0000-4000-8000-000000000002','ffffffff-0000-4000-8000-000000000001','Synthetic',100,'2026-12-01');
insert into public.product_suppliers(id,company_id)
values ('ffffffff-0000-4000-8000-000000000003','ffffffff-0000-4000-8000-000000000001');
insert into public.supplier_products(id,company_id,supplier_id,latest_cost,last_seen_date)
values ('ffffffff-0000-4000-8000-000000000004','ffffffff-0000-4000-8000-000000000001','ffffffff-0000-4000-8000-000000000003',100,'2026-12-01');
insert into public.supplier_product_matches(company_id,supplier_product_id,product_catalog_id,match_status)
values ('ffffffff-0000-4000-8000-000000000001','ffffffff-0000-4000-8000-000000000004','ffffffff-0000-4000-8000-000000000002','confirmed');
set local role service_role;
insert into public.purchase_cost_import_pending_rows(company_id,id,source_digest,source_file_name,source_headers,source_row_number,raw_values)
values
 ('ffffffff-0000-4000-8000-000000000001','ffffffff-0000-4000-8000-000000000005',repeat('a',64),'original.csv','["unit"]',2,'[""]'),
 ('ffffffff-0000-4000-8000-000000000001','ffffffff-0000-4000-8000-000000000006',repeat('a',64),'original.csv','["unit"]',3,'[""]');
do $$
declare
  company constant uuid := 'ffffffff-0000-4000-8000-000000000001';
  kept constant uuid := 'ffffffff-0000-4000-8000-000000000007';
  recovered constant uuid := 'ffffffff-0000-4000-8000-000000000008';
  replay constant uuid := 'ffffffff-0000-4000-8000-000000000009';
  recovery_id constant uuid := 'ffffffff-0000-4000-8000-000000000005';
  other_id constant uuid := 'ffffffff-0000-4000-8000-000000000006';
  rows constant jsonb := '[{"productId":"ffffffff-0000-4000-8000-000000000002","supplierProductId":"ffffffff-0000-4000-8000-000000000004","cost":100,"supplierCost":100,"selectedSourceRowNumber":2,"priceHeld":true,"priceDate":"2026-11-30","lineKey":"kept"}]';
  fixed jsonb := jsonb_build_array(rows->0 || jsonb_build_object('recoveryId', recovery_id, 'lineKey', 'recovered', 'unit', 'EA'));
  result jsonb;
begin
  perform public.save_purchase_cost_date_batch_v2(company, kept, '2026-11-30', rows, 'tester', 'original.csv');
  begin
    perform public.save_purchase_cost_recovery_batch_v2(company, recovered, '2026-11-30',
      jsonb_build_array(fixed->0 || '{"cost":-1}'::jsonb), 'tester', 'recovery.csv');
    raise exception 'invalid recovery unexpectedly saved';
  exception when others then
    if sqlerrm <> 'invalid_purchase_cost_date_row' then raise; end if;
  end;
  if (select count(*) from public.purchase_cost_import_pending_rows where company_id=company and status='pending') <> 2
     or exists(select 1 from public.purchase_cost_date_batches_v2 where company_id=company and id=recovered)
  then raise exception 'failed recovery wrote state'; end if;

  perform public.save_purchase_cost_recovery_batch_v2(company, recovered, '2026-11-30', fixed, 'tester', 'recovery.csv');
  result := public.save_purchase_cost_recovery_batch_v2(company, replay, '2026-11-30', fixed, 'tester', 'recovery.csv');
  if result->>'batchId' is distinct from recovered::text
     or exists(select 1 from public.purchase_cost_date_batches_v2 where company_id=company and id=replay)
     or (select count(*) from public.purchase_receipt_lines where company_id=company and purchase_cost_date_batch_id=recovered) <> 1
     or (select count(*) from public.purchase_receipt_lines where company_id=company and receipt_date='2026-11-30') <> 2
     or (select count(*) from public.purchase_receipt_effective where company_id=company and receipt_date='2026-11-30') <> 2
     or (select count(*) from public.product_catalog where company_id=company) <> 1
     or (select count(*) from public.product_suppliers where company_id=company) <> 1
     or (select count(*) from public.supplier_products where company_id=company) <> 1
     or not exists(select 1 from public.purchase_cost_import_pending_rows where company_id=company and id=recovery_id and status='resolved' and resolved_batch_id=recovered)
     or not exists(select 1 from public.purchase_cost_import_pending_rows where company_id=company and id=other_id and status='pending')
  then raise exception 'recovery replay or resolution invariant failed'; end if;
  perform public.restore_purchase_cost_date_batch_v2(company, recovered, 'tester');
  if (select count(*) from public.purchase_cost_import_pending_rows where company_id=company and status='pending') <> 2
     or (select count(*) from public.purchase_receipt_effective where company_id=company and receipt_date='2026-11-30') <> 1
  then raise exception 'restore failed to reopen recovered row'; end if;
end $$;
rollback;
