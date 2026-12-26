-- 20261222-merge-duplicate-products.sql 되돌리기.
-- 합친 뒤 새로 생긴 매입 이력과 연결은 남긴 상품에 그대로 둔다. 합치기 전에 있던 행만 원래 상품으로 되돌린다.
begin;
set local lock_timeout = '5s';

update public.product_catalog p
   set is_active = (b.before_row->>'isActive')::boolean, updated_at = now()
  from public.product_merge_backup_20261222 b
 where b.kind = 'product' and b.row_id = p.id and b.company_id = p.company_id;

update public.supplier_product_matches s
   set product_catalog_id = (b.before_row->>'product_catalog_id')::uuid, updated_at = now()
  from public.product_merge_backup_20261222 b
 where b.kind = 'match_moved' and b.row_id = s.id and s.product_catalog_id = b.kept_product_id;

insert into public.supplier_product_matches
select (jsonb_populate_record(null::public.supplier_product_matches, b.before_row)).*
  from public.product_merge_backup_20261222 b
 where b.kind = 'match_deleted'
on conflict do nothing;

update public.purchase_receipt_lines r
   set product_catalog_id = (b.before_row->>'productCatalogId')::uuid
  from public.product_merge_backup_20261222 b
 where b.kind = 'receipt' and b.row_id = r.id and r.product_catalog_id = b.kept_product_id;

update public.supplier_products sp
   set cost_confirmed = (b.before_row->>'costConfirmed')::boolean, updated_at = now()
  from public.product_merge_backup_20261222 b
 where b.kind = 'supplier_cost' and b.row_id = sp.id;

drop table public.product_merge_backup_20261222;
commit;
