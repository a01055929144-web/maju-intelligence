-- 12/30 관제탑: 중앙식자재 '사용 전 초기화' (대표 요청 21:31). 상품 마스터·매입 업로드·매입가·단가 항목을 모두 지우고 다시 올린다.
-- 남기는 것: 회사·거래처·매입처 목록(product_suppliers 55)·리드·배송·주문(0건)·기능 설정.
-- 전제: 이 회사의 주문·재고·문서·견적·약정이 0건일 때만 실행(아니면 중단).
-- 되돌리기: 같은 트랜잭션에서 reset_bak_jungang_20261230_* 백업 표에 전부 복사 → .down.sql로 복원.
-- 12/30 21:4x 대표 승인 후 적용 완료(db-approval/jungang-pre-use-reset.md).
begin;
set local lock_timeout = '5s';
set local statement_timeout = '300s';

do $$
declare n bigint;
begin
  -- 0) 사용 중이면 중단
  select (select count(*) from public.store_order_lines where company_id='b880a864-621f-4b9c-8b1d-5dab71cae51b')
       + (select count(*) from public.inventory_movements where company_id='b880a864-621f-4b9c-8b1d-5dab71cae51b')
       + (select count(*) from public.business_document_lines where company_id='b880a864-621f-4b9c-8b1d-5dab71cae51b')
       + (select count(*) from public.sales_quote_items where company_id='b880a864-621f-4b9c-8b1d-5dab71cae51b')
       + (select count(*) from public.customer_price_agreements where company_id='b880a864-621f-4b9c-8b1d-5dab71cae51b')
       + (select count(*) from public.delivery_event_items where company_id='b880a864-621f-4b9c-8b1d-5dab71cae51b')
    into n;
  if n <> 0 then raise exception 'in use: %', n; end if;
  if exists (select 1 from information_schema.tables where table_schema='public' and table_name like 'reset_bak_jungang_20261230_%') then raise exception 'backup already exists'; end if;
end $$;

create table public.reset_bak_jungang_20261230_price_recalc_changes as select * from public.price_recalc_changes where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
create table public.reset_bak_jungang_20261230_pricing_items as select * from public.pricing_items where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
create table public.reset_bak_jungang_20261230_purchase_cost_import_pending_rows as select * from public.purchase_cost_import_pending_rows where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
create table public.reset_bak_jungang_20261230_purchase_receipt_line_overrides as select * from public.purchase_receipt_line_overrides where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
create table public.reset_bak_jungang_20261230_purchase_receipt_correction_events as select * from public.purchase_receipt_correction_events where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
create table public.reset_bak_jungang_20261230_purchase_receipt_lines as select * from public.purchase_receipt_lines where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
create table public.reset_bak_jungang_20261230_purchase_cost_date_batches_v2 as select * from public.purchase_cost_date_batches_v2 where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
create table public.reset_bak_jungang_20261230_product_price_observations as select * from public.product_price_observations where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
create table public.reset_bak_jungang_20261230_supplier_product_cost_history as select * from public.supplier_product_cost_history where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
create table public.reset_bak_jungang_20261230_supplier_product_matches as select * from public.supplier_product_matches where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
create table public.reset_bak_jungang_20261230_supplier_products as select * from public.supplier_products where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
create table public.reset_bak_jungang_20261230_product_catalog_imports as select * from public.product_catalog_imports where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
create table public.reset_bak_jungang_20261230_product_master_imports as select * from public.product_master_imports where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
create table public.reset_bak_jungang_20261230_product_catalog as select * from public.product_catalog where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
create table public.reset_bak_jungang_20261230_product_code_counters as select * from public.product_code_counters where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';

-- 백업 표는 API로 보이지 않게 잠근다(적용 시 추가)
do $$ declare t text; begin
  for t in select table_name from information_schema.tables where table_schema='public' and table_name like 'reset_bak_jungang_20261230_%' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

delete from public.price_recalc_changes where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
delete from public.pricing_items where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
delete from public.purchase_cost_import_pending_rows where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
delete from public.purchase_receipt_line_overrides where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
delete from public.purchase_receipt_correction_events where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
delete from public.purchase_receipt_lines where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
delete from public.purchase_cost_date_batches_v2 where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
delete from public.product_price_observations where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
delete from public.supplier_product_cost_history where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
delete from public.supplier_product_matches where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
delete from public.supplier_products where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
delete from public.product_catalog_imports where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
delete from public.product_master_imports where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
delete from public.product_catalog where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
delete from public.product_code_counters where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';

do $$ begin
  if exists (select 1 from public.product_catalog where company_id='b880a864-621f-4b9c-8b1d-5dab71cae51b') or exists (select 1 from public.purchase_receipt_lines where company_id='b880a864-621f-4b9c-8b1d-5dab71cae51b') then raise exception 'not empty after reset'; end if;
end $$;

insert into public.admin_audit_logs (action, target_type, target_id, metadata)
values ('db_data_fix_applied', 'company', null, jsonb_build_object('file', '20261230-jungang-pre-use-reset.sql', 'company', 'b880a864-621f-4b9c-8b1d-5dab71cae51b', 'backup_prefix', 'reset_bak_jungang_20261230_'));

commit;
