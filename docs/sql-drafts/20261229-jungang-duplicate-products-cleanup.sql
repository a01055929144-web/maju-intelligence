-- 12/29 중앙식자재: 매입 10·11월 파일 "상품 등록 단계"에서 마스터와 연결되지 못해 새로 생긴 상품 229개 정리.
-- 원인: 마스터 원문 "품목명 [규격]" ↔ 매입 파일 품목명·규격 분리 → 키 불일치(#2583에서 수정).
-- 조건: 중앙식자재, source='supplier', 2026-12-29 생성, 매입 이력·주문·단가표·재고·약정 0(사전 확인 0건).
-- 지운 뒤 같은 매입 파일을 다시 올리면 마스터 상품에 연결되고, 마스터에 없는 품목만 새로 등록된다.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

create table if not exists public.jungang_dup_products_backup_20261229 as
  select * from public.product_catalog where false;
create table if not exists public.jungang_dup_matches_backup_20261229 as
  select * from public.supplier_product_matches where false;

with targets as (
  select id from public.product_catalog
   where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b' and source = 'supplier'
     and created_at >= '2026-12-29 00:00+09' and created_at < '2026-12-30 00:00+09'
     and not exists (select 1 from public.purchase_receipt_lines r where r.product_catalog_id = product_catalog.id)
)
insert into public.jungang_dup_matches_backup_20261229
select m.* from public.supplier_product_matches m where m.product_catalog_id in (select id from targets);

insert into public.jungang_dup_products_backup_20261229
select p.* from public.product_catalog p
 where p.company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b' and p.source = 'supplier'
   and p.created_at >= '2026-12-29 00:00+09' and p.created_at < '2026-12-30 00:00+09'
   and not exists (select 1 from public.purchase_receipt_lines r where r.product_catalog_id = p.id);

delete from public.product_catalog p
 where p.id in (select id from public.jungang_dup_products_backup_20261229)
   and p.company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';

alter table public.jungang_dup_products_backup_20261229 enable row level security;
alter table public.jungang_dup_matches_backup_20261229 enable row level security;
revoke all on public.jungang_dup_products_backup_20261229, public.jungang_dup_matches_backup_20261229 from public, anon, authenticated;
commit;
