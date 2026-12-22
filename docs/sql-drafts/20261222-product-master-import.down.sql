-- 20261222-product-master-import.sql 되돌리기. 반영한 마스터가 남아 있으면 멈춘다: 먼저 restore_product_master_import로 되돌린다.
-- Draft only; do not run without DB approval.
begin;
set local lock_timeout = '5s';
do $$ begin
  if exists (select 1 from public.product_master_imports where status = 'applied') then raise exception 'product_master_restore_first'; end if;
  if exists (select 1 from public.product_catalog where auto_activate) then raise exception 'product_master_hidden_products_remain'; end if;
end $$;
drop trigger if exists activate_purchased_master_products_insert on public.purchase_receipt_lines;
drop trigger if exists activate_purchased_master_products_update on public.purchase_receipt_lines;
drop trigger if exists product_catalog_clear_auto_activate on public.product_catalog;
drop function if exists public.activate_purchased_master_products();
drop function if exists public.product_catalog_clear_auto_activate();
drop function if exists public.restore_product_master_import(uuid, uuid);
drop function if exists public.apply_product_master(uuid, text, text, jsonb);
create or replace function public.product_catalog_lock_product_code() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.product_code is not null and new.product_code is distinct from old.product_code then
    raise exception '품목코드는 변경할 수 없습니다 (%).', old.product_code;
  end if;
  return new;
end $$;
alter table public.product_catalog drop constraint if exists product_catalog_default_supplier_fk;
drop index if exists public.product_catalog_default_supplier_idx;
alter table public.product_catalog drop column if exists default_supplier_id, drop column if exists auto_activate;
drop table if exists public.product_master_imports;
notify pgrst, 'reload schema';
commit;
