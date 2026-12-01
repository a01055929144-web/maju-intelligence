\set ON_ERROR_STOP on
-- CC29-06: 매장 공용 장바구니 v2(충돌 감지·이름·접수 뒤 비우기). CX-157 시험(store_member_order_test) 안에서 CC29-05 다음에 실행한다.
do $$ begin
  if current_database()<>'store_member_order_test' or current_setting('server_version_num')::int/10000<>17
    then raise exception 'cc29_06_disposable_pg17_required'; end if;
end $$;
\-- 시험 DB의 app_users 는 (id,status) 뿐이라 운영에 있는 name 칸을 시험용으로 더한다.
alter table public.app_users add column if not exists name text;
update public.app_users set name='김점주' where id='50000000-0000-4000-8000-000000000001';
update public.app_users set name='이직원' where id='50000000-0000-4000-8000-000000000002';
\ir ../../docs/sql-drafts/2026-12-02-CC29-06-store-shared-cart-v2.sql
update public.store_order_settings set self_order_enabled=true where company_id='00000000-0000-4000-8000-000000000001';
delete from public.store_order_cart where company_id='00000000-0000-4000-8000-000000000001';

do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a constant uuid:='30000000-0000-4000-8000-000000000001';
  owner constant uuid:='50000000-0000-4000-8000-000000000001'; staff constant uuid:='50000000-0000-4000-8000-000000000002';
  p1 constant uuid:='60000000-0000-4000-8000-000000000001'; p2 constant uuid:='60000000-0000-4000-8000-0000000000a2';
  r jsonb; t1 timestamptz; t2 timestamptz; n int;
begin
  -- 새 줄(기대값 null) 저장 → 읽기에 수량·시각·이름
  r:=public.save_store_order_cart_line_v2(c,a,owner,p1,null,3,null);
  if (r->>'conflict')::boolean or (r->>'quantity')::numeric<>3 then raise exception 'cc29_06_new_%',r; end if;
  t1:=(r->>'updatedAt')::timestamptz;
  if (select count(*) from public.store_order_cart_lines_v2(c,a,staff) where product_id=p1 and quantity=3 and updated_by_name='김점주')<>1
    then raise exception 'cc29_06_read'; end if;

  -- 다른 구성원이 같은 기대값으로 바꾸면 성공, 처음 사람이 낡은 기대값으로 바꾸면 충돌(쓰지 않음, 상대 값·이름·시각 반환)
  r:=public.save_store_order_cart_line_v2(c,a,staff,p1,null,5,t1);
  if (r->>'conflict')::boolean then raise exception 'cc29_06_second_%',r; end if;
  t2:=(r->>'updatedAt')::timestamptz;
  r:=public.save_store_order_cart_line_v2(c,a,owner,p1,null,4,t1);
  if not (r->>'conflict')::boolean or (r->>'quantity')::numeric<>5 or (r->>'updatedByName') is distinct from '이직원' or (r->>'updatedAt')::timestamptz<>t2
    or (select quantity from public.store_order_cart where store_account_id=a and product_id=p1)<>5 then raise exception 'cc29_06_conflict_%',r; end if;
  -- 새 줄인 줄 알았는데 이미 있음 → 충돌
  r:=public.save_store_order_cart_line_v2(c,a,owner,p1,null,9,null);
  if not (r->>'conflict')::boolean then raise exception 'cc29_06_exists_missed'; end if;
  -- 줄이 이미 지워졌는데 기대값을 들고 오면 충돌(quantity 0)
  r:=public.save_store_order_cart_line_v2(c,a,owner,p2,null,1,now());
  if not (r->>'conflict')::boolean or (r->>'quantity')::numeric<>0 then raise exception 'cc29_06_gone_%',r; end if;

  -- 0 = 삭제, 잘못된 수량·없는 품목·구성원 아님
  r:=public.save_store_order_cart_line_v2(c,a,owner,p1,null,0,t2);
  if (r->>'conflict')::boolean or exists(select 1 from public.store_order_cart where store_account_id=a and product_id=p1) then raise exception 'cc29_06_delete_%',r; end if;
  begin perform public.save_store_order_cart_line_v2(c,a,owner,p1,null,1.2345,null); raise exception 'cc29_06_scale_missed';
  exception when raise_exception then if sqlerrm<>'quantity_invalid' then raise; end if; end;
  begin perform public.save_store_order_cart_line_v2(c,a,owner,p1,null,-1,null); raise exception 'cc29_06_negative_missed';
  exception when raise_exception then if sqlerrm<>'quantity_invalid' then raise; end if; end;
  begin perform public.save_store_order_cart_line_v2(c,a,owner,gen_random_uuid(),null,1,null); raise exception 'cc29_06_product_missed';
  exception when raise_exception then if sqlerrm<>'Product unavailable' then raise; end if; end;
  begin perform public.save_store_order_cart_line_v2(c,a,gen_random_uuid(),p1,null,1,null); raise exception 'cc29_06_member_missed';
  exception when raise_exception then if sqlerrm<>'Store member unavailable' then raise; end if; end;
  begin perform * from public.store_order_cart_lines_v2(c,a,gen_random_uuid()); if found then raise exception 'cc29_06_read_scope'; end if; end;

  -- 접수 뒤 비우기: 수량이 그대로인 줄만 지운다
  perform public.save_store_order_cart_line_v2(c,a,owner,p1,null,2,null);
  r:=public.save_store_order_cart_line_v2(c,a,owner,p2,null,7,null);
  n:=public.clear_store_order_cart_v1(c,a,staff,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',2),jsonb_build_object('productId',p2,'quantity',6)));
  if n<>1 or exists(select 1 from public.store_order_cart where store_account_id=a and product_id=p1)
    or not exists(select 1 from public.store_order_cart where store_account_id=a and product_id=p2 and quantity=7) then raise exception 'cc29_06_clear_%',n; end if;
  begin perform public.clear_store_order_cart_v1(c,a,gen_random_uuid(),'[]'::jsonb); raise exception 'cc29_06_clear_member_missed';
  exception when raise_exception then if sqlerrm<>'Store member unavailable' then raise; end if; end;
  delete from public.store_order_cart where company_id=c;
end $$;

do $$ begin
  if has_function_privilege('anon','public.save_store_order_cart_line_v2(uuid,uuid,uuid,uuid,uuid,numeric,timestamptz)','execute')
    or has_function_privilege('authenticated','public.store_order_cart_lines_v2(uuid,uuid,uuid)','execute')
    or has_function_privilege('authenticated','public.clear_store_order_cart_v1(uuid,uuid,uuid,jsonb)','execute')
    or not has_function_privilege('service_role','public.save_store_order_cart_line_v2(uuid,uuid,uuid,uuid,uuid,numeric,timestamptz)','execute')
    then raise exception 'cc29_06_privileges'; end if;
end $$;

\ir ../../docs/sql-drafts/2026-12-02-CC29-06-store-shared-cart-v2.down.sql
do $$ begin
  if to_regprocedure('public.save_store_order_cart_line_v2(uuid,uuid,uuid,uuid,uuid,numeric,timestamptz)') is not null
    or to_regprocedure('public.store_order_cart_lines_v2(uuid,uuid,uuid)') is not null
    or to_regprocedure('public.clear_store_order_cart_v1(uuid,uuid,uuid,jsonb)') is not null then raise exception 'cc29_06_down_incomplete'; end if;
end $$;
select 'cc29_06_store_shared_cart_pg17_pass';
