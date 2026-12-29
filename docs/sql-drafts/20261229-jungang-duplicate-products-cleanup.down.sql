-- down: 백업에서 상품·연결 복원(같은 id). 복원 뒤 백업 표는 남겨 둔다.
begin;
set local lock_timeout = '3s';
insert into public.product_catalog select * from public.jungang_dup_products_backup_20261229 on conflict (id) do nothing;
insert into public.supplier_product_matches select * from public.jungang_dup_matches_backup_20261229 on conflict do nothing;
commit;
