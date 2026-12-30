-- 12/30 관제탑: 중앙식자재가 같은 품목코드의 상품명을 바꿔서(원효→삼도, 사발면→사발면(소)) 생긴 매입 신규 상품 2개를 원래 코드로 합친다.
--   P-000230 산고추지/원효 → 0238 산고추지/삼도
--   P-000231 육개장사발면/농심 → 0031 육개장사발면(소)/농심
-- 대상: 매입처 상품 연결 3건, 매입 줄 2건, 단가표 항목 1건, 상품 2건(판매 중지). 다른 회사·다른 상품은 건드리지 않는다.
-- Draft only; do not run without DB approval.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $$
declare n int;
begin
  -- 0) 전제 확인: 회사·코드·상태가 다르면 중단
  select count(*) into n from public.product_catalog
   where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b'
     and ((id = '22e68063-cbba-4597-88cd-db1402f32c92' and product_code = 'P-000230' and is_active)
       or (id = 'c4c85c59-4783-4b9d-8d5b-9e6da1d5ca84' and product_code = 'P-000231' and is_active)
       or (id = '14557ca5-535c-4352-8428-dfa5f0302a2b' and product_code = '0238')
       or (id = '61e3a3d7-0760-45c4-96d7-d548c87af70f' and product_code = '0031'));
  if n <> 4 then raise exception 'precondition failed: products %', n; end if;

  -- 1) 매입처 상품 연결: 원효 → 0238, 육개장/농심 → 0031, 잘못 붙은 후보 1건 삭제
  update public.supplier_product_matches set product_catalog_id = '14557ca5-535c-4352-8428-dfa5f0302a2b', updated_at = now()
   where id = 'd59b07a7-516e-4237-9606-c51677ceb75f' and product_catalog_id = '22e68063-cbba-4597-88cd-db1402f32c92';
  get diagnostics n = row_count; if n <> 1 then raise exception 'match d59b %', n; end if;
  update public.supplier_product_matches set product_catalog_id = '61e3a3d7-0760-45c4-96d7-d548c87af70f', updated_at = now()
   where id = 'be3673c9-c1e3-43b4-b3ed-b2fa9342fe7a' and product_catalog_id = 'c4c85c59-4783-4b9d-8d5b-9e6da1d5ca84';
  get diagnostics n = row_count; if n <> 1 then raise exception 'match be36 %', n; end if;
  delete from public.supplier_product_matches
   where id = 'b958187e-ce61-4940-b050-b6867c3cb6ab' and product_catalog_id = '22e68063-cbba-4597-88cd-db1402f32c92' and match_status = 'candidate';
  get diagnostics n = row_count; if n <> 1 then raise exception 'match b958 %', n; end if;

  -- 2) 매입 줄 2건을 원래 코드로
  update public.purchase_receipt_lines set product_catalog_id = '14557ca5-535c-4352-8428-dfa5f0302a2b'
   where id = '47d44fb5-f192-4fe2-8c50-224009c54309' and product_catalog_id = '22e68063-cbba-4597-88cd-db1402f32c92';
  get diagnostics n = row_count; if n <> 1 then raise exception 'line 47d4 %', n; end if;
  update public.purchase_receipt_lines set product_catalog_id = '61e3a3d7-0760-45c4-96d7-d548c87af70f'
   where id = '0f0bda17-eff0-45a7-ae89-e7af432b1d96' and product_catalog_id = 'c4c85c59-4783-4b9d-8d5b-9e6da1d5ca84';
  get diagnostics n = row_count; if n <> 1 then raise exception 'line 0f0b %', n; end if;

  -- 3) P-000230 단가표 항목 삭제(0238에 최신 매입가 항목이 이미 있음)
  delete from public.pricing_items where product_id = '22e68063-cbba-4597-88cd-db1402f32c92';
  get diagnostics n = row_count; if n > 1 then raise exception 'pricing %', n; end if;

  -- 4) 두 상품 판매 중지(삭제하지 않음)
  update public.product_catalog set is_active = false, updated_at = now()
   where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b'
     and id in ('22e68063-cbba-4597-88cd-db1402f32c92', 'c4c85c59-4783-4b9d-8d5b-9e6da1d5ca84');
  get diagnostics n = row_count; if n <> 2 then raise exception 'deactivate %', n; end if;
end $$;

insert into public.admin_audit_logs (action, target_type, target_id, metadata)
values ('db_data_fix_applied', 'product_catalog', null,
        jsonb_build_object('file', '20261230-jungang-renamed-products-merge.sql', 'company', 'b880a864-621f-4b9c-8b1d-5dab71cae51b',
                           'merged', jsonb_build_array('P-000230->0238', 'P-000231->0031')));

commit;
