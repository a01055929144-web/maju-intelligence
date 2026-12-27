-- 12/28 03:44 장애: 매장 /store가 10초 시간 초과. store_member_catalog_v2가 회사 전체 활성 품목(945개)마다
-- self_order_price_v2 → received_document_price_candidates_v1(받은 문서 전체 파싱)을 불러 8초 statement_timeout에 걸림.
-- 해결: 거르기·정렬·페이지 자르기를 먼저 하고, 잘린 50건에만 가격·행사를 계산한다. 서명·반환 열·정렬·권한 동일.
begin;
set local lock_timeout='3s';
set local statement_timeout='20s';
CREATE OR REPLACE FUNCTION public.store_member_catalog_v2(p_account uuid, p_user uuid, p_date date, p_company uuid DEFAULT NULL::uuid, p_large_category text DEFAULT NULL::text, p_middle_category text DEFAULT NULL::text, p_small_category text DEFAULT NULL::text, p_search text DEFAULT NULL::text, p_page integer DEFAULT 1)
 RETURNS TABLE(company_id uuid, store_account_id uuid, order_blockers text[], can_order boolean, price_visible boolean, product_id uuid, product_name text, sales_spec text, sales_unit text, photo_url text, large_category text, middle_category text, small_category text, tax_type text, price bigint, includes_tax boolean, market boolean, price_source text, promise_until date, order_cutoff_days_before smallint, order_cutoff_time time without time zone, promotions jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if p_account is null or p_user is null or p_date is null or p_page not between 1 and 10000 then
    raise exception using errcode='22023',message='invalid_store_catalog_request';
  end if;

  return query
  with anchor as (
    select account.store_profile_id,account.id
    from public.store_accounts account
    where account.id=p_account
      and public.self_order_member(account.company_id,account.id,p_user) is not null
  ), scopes as materialized (
    select account.company_id,account.id,account.customer_id,
      public.store_order_eligibility(account.company_id,account.id,p_user) blockers
    from anchor
    join public.store_accounts account
      on account.store_profile_id=anchor.store_profile_id or account.id=anchor.id
    where (p_company is null or account.company_id=p_company)
      and public.self_order_member(account.company_id,account.id,p_user) is not null
  ), visible_scopes as materialized (
    select scopes.*,
      public.cx123_store_price_visible(scopes.company_id,scopes.id,scopes.blockers) show_price
    from scopes
  ), catalog as (
    select scope.company_id,scope.id store_account_id,scope.customer_id,scope.blockers,scope.show_price,
      product.id product_id,
      coalesce(nullif(btrim(product.sales_product_name),''),nullif(btrim(product.canonical_name),''),product.purchase_product_name) product_name,
      product.sales_spec,product.sales_unit,product.photo_url,
      case category.level when 1 then category.name when 2 then parent.name else grandparent.name end large_category,
      case category.level when 2 then category.name when 3 then parent.name end middle_category,
      case category.level when 3 then category.name end small_category,
      product.order_cutoff_days_before,product.order_cutoff_time
    from visible_scopes scope
    join public.product_catalog product on product.company_id=scope.company_id and product.is_active
    left join public.product_categories category
      on category.company_id=product.company_id and category.id=product.category_id and category.is_active
    left join public.product_categories parent
      on parent.company_id=category.company_id and parent.id=category.parent_id and parent.is_active
    left join public.product_categories grandparent
      on grandparent.company_id=parent.company_id and grandparent.id=parent.parent_id and grandparent.is_active
  ), paged as materialized (
    -- 12/28: 가격 계산(self_order_price_v2)은 품목마다 받은 문서를 다시 읽어 비싸므로, 거르고·정렬하고·자른 50건에만 한다.
    select catalog.* from catalog
    where (nullif(btrim(p_large_category),'') is null or catalog.large_category=p_large_category)
      and (nullif(btrim(p_middle_category),'') is null or catalog.middle_category=p_middle_category)
      and (nullif(btrim(p_small_category),'') is null or catalog.small_category=p_small_category)
      and (nullif(btrim(p_search),'') is null or position(lower(btrim(p_search)) in lower(
        concat_ws(' ',catalog.product_name,catalog.sales_spec,catalog.sales_unit)
      ))>0)
    order by catalog.company_id,catalog.product_name,catalog.product_id
    limit 50 offset ((p_page-1)*50)
  )
  select paged.company_id,paged.store_account_id,paged.blockers,
    cardinality(paged.blockers)=0,paged.show_price,paged.product_id,paged.product_name,
    paged.sales_spec,paged.sales_unit,paged.photo_url,paged.large_category,
    paged.middle_category,paged.small_category,priced.tax_type,
    case when paged.show_price then priced.price end,
    case when paged.show_price then priced.includes_tax end,
    priced.market,case when paged.show_price then priced.source end,
    case when paged.show_price then priced.promise_until end,
    paged.order_cutoff_days_before,paged.order_cutoff_time,coalesce(promotion.items,'[]'::jsonb)
  from paged
  cross join lateral public.self_order_price_v2(paged.company_id,paged.customer_id,paged.product_id,p_date,true) priced
  left join lateral (
    select jsonb_agg(jsonb_build_object(
      'id',active.id,'name',active.display_name,
      'price',case when paged.show_price then active.price end,
      'taxType',active.tax_type,'badge',active.badge,'endsOn',active.ends_on,
      'stock',active.stock,'perStoreLimit',active.per_store_limit
    ) order by active.ends_on,active.id) items
    from public.pricing_promotions active
    where active.company_id=paged.company_id and active.product_id=paged.product_id
      and p_date between active.starts_on and active.ends_on
      and (active.stock is null or active.stock>0)
  ) promotion on true
  order by paged.company_id,paged.product_name,paged.product_id;
end $function$;

insert into public.admin_audit_logs(action, target_type, metadata)
values ('db_migration_applied', 'sql_draft', jsonb_build_object('file', 'docs/sql-drafts/20261228-store-catalog-page-first.sql'));
commit;
