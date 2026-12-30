-- 되돌리기: 20261230-jungang-renamed-products-merge.sql 적용 전 값으로 복원
begin;
set local lock_timeout = '3s';
update public.product_catalog set is_active = true, updated_at = now()
 where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b'
   and id in ('22e68063-cbba-4597-88cd-db1402f32c92', 'c4c85c59-4783-4b9d-8d5b-9e6da1d5ca84');
update public.supplier_product_matches set product_catalog_id = '22e68063-cbba-4597-88cd-db1402f32c92' where id = 'd59b07a7-516e-4237-9606-c51677ceb75f';
update public.supplier_product_matches set product_catalog_id = 'c4c85c59-4783-4b9d-8d5b-9e6da1d5ca84' where id = 'be3673c9-c1e3-43b4-b3ed-b2fa9342fe7a';
insert into public.supplier_product_matches (id, company_id, created_at, updated_at, match_score, match_status, name_matches, spec_matches, unit_matches, brand_matches, candidate_rank, origin_matches, product_catalog_id, supplier_product_id, conversion_confirmed)
values ('b958187e-ce61-4940-b050-b6867c3cb6ab', 'b880a864-621f-4b9c-8b1d-5dab71cae51b', '2026-12-29T16:13:38.032059+00', now(), 15, 'candidate', false, false, true, false, 1, false, '22e68063-cbba-4597-88cd-db1402f32c92', '2ef74bf5-c0c8-487c-9084-70a3329d2879', false)
on conflict (id) do nothing;
update public.purchase_receipt_lines set product_catalog_id = '22e68063-cbba-4597-88cd-db1402f32c92' where id = '47d44fb5-f192-4fe2-8c50-224009c54309';
update public.purchase_receipt_lines set product_catalog_id = 'c4c85c59-4783-4b9d-8d5b-9e6da1d5ca84' where id = '0f0bda17-eff0-45a7-ae89-e7af432b1d96';
-- pricing_items(P-000230, price 15000)은 단가표 재계산으로 다시 생긴다.
insert into public.admin_audit_logs (action, target_type, target_id, metadata)
values ('db_data_fix_reverted', 'product_catalog', null, jsonb_build_object('file', '20261230-jungang-renamed-products-merge.down.sql'));
commit;
