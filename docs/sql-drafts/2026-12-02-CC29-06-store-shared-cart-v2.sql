-- DRAFT ONLY. CC29-06 ①: 매장 공용 장바구니 v2 — 마지막 쓰기 승리 대신 "내가 본 값이 그대로일 때만 저장", 충돌이면 상대 값을 돌려준다.
-- 기존 store_order_cart·save_store_order_cart_line·store_order_cart_lines(S-2a, 운영 적용됨)는 그대로 둔다(공개 문서 쇼핑 장바구니가 쓴다).
-- 주문 접수 뒤 비우기: S-2a place_store_account_order 는 "새 주문(p_order_id is null)" 일 때만 같은 수량 줄을 지운다 → 같은 날 합쳐진 주문·수정에는
--   지우지 않으므로, 화면이 접수 직후 clear_store_order_cart_v1 을 부른다(접수한 수량과 같은 줄만 지움 = 그 사이 다른 사람이 바꾼 줄은 남김).
begin;
set local lock_timeout='3s'; set local statement_timeout='30s';
do $$ begin
  if to_regclass('public.store_order_cart') is null or to_regprocedure('public.self_order_member(uuid,uuid,uuid)') is null
    or to_regclass('public.store_account_members') is null or to_regclass('public.app_users') is null then raise exception 'cc29_06_dependencies_required'; end if;
  if to_regprocedure('public.save_store_order_cart_line_v2(uuid,uuid,uuid,uuid,uuid,numeric,timestamptz)') is not null then raise exception 'cc29_06_already_applied'; end if;
end $$;

-- 줄마다 마지막으로 바꾼 사람 이름·시각을 함께 읽는다(이름은 app_users.name, 없으면 "이름 미등록").
create function public.store_order_cart_lines_v2(p_company uuid, p_account uuid, p_user uuid)
returns table(product_id uuid, promotion_id uuid, quantity numeric, updated_at timestamptz, updated_by_member_id uuid, updated_by_name text)
language sql stable security invoker set search_path = public, pg_temp as $$
  select c.product_id, c.promotion_id, c.quantity, c.updated_at, c.updated_by_member_id,
         coalesce(nullif(btrim(u.name), ''), '이름 미등록')
  from public.store_order_cart c
  join public.store_order_settings s on s.company_id = c.company_id and s.self_order_enabled
  left join public.store_account_members m on m.company_id = c.company_id and m.id = c.updated_by_member_id
  left join public.app_users u on u.id = m.auth_user_id
  where c.company_id = p_company and c.store_account_id = p_account
    and public.self_order_member(p_company, p_account, p_user) is not null
  order by c.updated_at desc, c.product_id, c.promotion_id
$$;

-- 저장: 기대값(p_expected_updated_at)이 지금 값과 같을 때만(밀리초 단위 비교 — 브라우저 Date 왕복 오차 흡수). 새 줄은 기대값 null.
-- 충돌이면 쓰지 않고 {conflict:true, quantity, updatedByName, updatedAt} (줄이 이미 지워졌으면 quantity 0).
-- p_quantity = 0 은 삭제.
create function public.save_store_order_cart_line_v2(
  p_company uuid, p_account uuid, p_user uuid, p_product uuid, p_promotion uuid, p_quantity numeric, p_expected_updated_at timestamptz
) returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  v_member uuid; cur public.store_order_cart%rowtype; v_name text; v_saved timestamptz;
begin
  perform 1 from public.store_accounts where company_id = p_company and id = p_account for update;
  v_member := public.self_order_member(p_company, p_account, p_user);
  if v_member is null or not exists (select 1 from public.store_order_settings where company_id = p_company and self_order_enabled)
    then raise exception 'Store member unavailable'; end if;
  if p_quantity is null or p_quantity < 0 or p_quantity > 100000 or scale(p_quantity) > 3 then raise exception 'quantity_invalid'; end if;

  select * into cur from public.store_order_cart
   where company_id = p_company and store_account_id = p_account and product_id = p_product and promotion_id is not distinct from p_promotion;
  if found and (p_expected_updated_at is null or date_trunc('milliseconds', cur.updated_at) <> date_trunc('milliseconds', p_expected_updated_at))
    or not found and p_expected_updated_at is not null then
    if found then
      select coalesce(nullif(btrim(u.name), ''), '이름 미등록') into v_name
        from public.store_account_members m join public.app_users u on u.id = m.auth_user_id
       where m.company_id = p_company and m.id = cur.updated_by_member_id;
    end if;
    return jsonb_build_object('conflict', true, 'quantity', case when found then cur.quantity else 0 end,
      'updatedByName', coalesce(v_name, case when found then '이름 미등록' end), 'updatedAt', case when found then cur.updated_at end);
  end if;

  if p_quantity = 0 then
    delete from public.store_order_cart where company_id = p_company and store_account_id = p_account
      and product_id = p_product and promotion_id is not distinct from p_promotion;
    return jsonb_build_object('conflict', false, 'quantity', 0, 'updatedAt', null);
  end if;
  if not exists (select 1 from public.product_catalog where company_id = p_company and id = p_product and is_active)
    or (p_promotion is not null and not exists (
      select 1 from public.pricing_promotions where company_id = p_company and id = p_promotion and product_id = p_product
    )) then raise exception 'Product unavailable'; end if;
  insert into public.store_order_cart(company_id, store_account_id, product_id, promotion_id, quantity, updated_by_member_id)
    values (p_company, p_account, p_product, p_promotion, p_quantity, v_member)
  on conflict (company_id, store_account_id, product_id, promotion_id) do update
    set quantity = excluded.quantity, updated_by_member_id = excluded.updated_by_member_id, updated_at = clock_timestamp()
  returning updated_at into v_saved;
  return jsonb_build_object('conflict', false, 'quantity', p_quantity, 'updatedAt', v_saved);
end $$;

-- 접수 뒤 비우기: 접수한 줄 중 수량이 그대로인 줄만 지운다. 지운 줄 수를 돌려준다.
create function public.clear_store_order_cart_v1(p_company uuid, p_account uuid, p_user uuid, p_lines jsonb)
returns integer language plpgsql security invoker set search_path = public, pg_temp as $$
declare n integer;
begin
  perform 1 from public.store_accounts where company_id = p_company and id = p_account for update;
  if public.self_order_member(p_company, p_account, p_user) is null then raise exception 'Store member unavailable'; end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > 500 then raise exception 'cart_lines_invalid'; end if;
  delete from public.store_order_cart c using jsonb_array_elements(p_lines) line
   where c.company_id = p_company and c.store_account_id = p_account
     and c.product_id = (line->>'productId')::uuid
     and c.promotion_id is not distinct from nullif(line->>'promotionId', '')::uuid
     and c.quantity = (line->>'quantity')::numeric;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.store_order_cart_lines_v2(uuid,uuid,uuid), public.save_store_order_cart_line_v2(uuid,uuid,uuid,uuid,uuid,numeric,timestamptz),
  public.clear_store_order_cart_v1(uuid,uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.store_order_cart_lines_v2(uuid,uuid,uuid), public.save_store_order_cart_line_v2(uuid,uuid,uuid,uuid,uuid,numeric,timestamptz),
  public.clear_store_order_cart_v1(uuid,uuid,uuid,jsonb) to service_role;
commit;
