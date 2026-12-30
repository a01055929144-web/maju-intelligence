-- 되돌리기: 20261230-jungang-pre-use-reset.sql 이전 상태로 복원(백업 표에서 다시 넣기). 원래 값 그대로 넣는다.
-- 다시 올린 데이터가 있으면 먼저 그 데이터를 지워야 한다(키 충돌 시 중단).
begin;
set local lock_timeout = '5s';
set local statement_timeout = '300s';
-- (운영 권한상 session_replication_role 변경 불가 → 트리거가 켜진 채로 원래 값 그대로 넣는다)

insert into public.product_code_counters select * from public.reset_bak_jungang_20261230_product_code_counters;
insert into public.product_catalog select * from public.reset_bak_jungang_20261230_product_catalog;
insert into public.product_master_imports select * from public.reset_bak_jungang_20261230_product_master_imports;
insert into public.product_catalog_imports select * from public.reset_bak_jungang_20261230_product_catalog_imports;
insert into public.supplier_products select * from public.reset_bak_jungang_20261230_supplier_products;
insert into public.supplier_product_matches select * from public.reset_bak_jungang_20261230_supplier_product_matches;
insert into public.supplier_product_cost_history select * from public.reset_bak_jungang_20261230_supplier_product_cost_history;
insert into public.product_price_observations select * from public.reset_bak_jungang_20261230_product_price_observations;
insert into public.purchase_cost_date_batches_v2 select * from public.reset_bak_jungang_20261230_purchase_cost_date_batches_v2;
insert into public.purchase_receipt_lines select * from public.reset_bak_jungang_20261230_purchase_receipt_lines;
insert into public.purchase_receipt_correction_events select * from public.reset_bak_jungang_20261230_purchase_receipt_correction_events;
insert into public.purchase_receipt_line_overrides select * from public.reset_bak_jungang_20261230_purchase_receipt_line_overrides;
insert into public.purchase_cost_import_pending_rows select * from public.reset_bak_jungang_20261230_purchase_cost_import_pending_rows;
insert into public.pricing_items select * from public.reset_bak_jungang_20261230_pricing_items;
insert into public.price_recalc_changes select * from public.reset_bak_jungang_20261230_price_recalc_changes;

insert into public.admin_audit_logs (action, target_type, target_id, metadata)
values ('db_data_fix_reverted', 'company', null, jsonb_build_object('file', '20261230-jungang-pre-use-reset.down.sql', 'company', 'b880a864-621f-4b9c-8b1d-5dab71cae51b'));

commit;
