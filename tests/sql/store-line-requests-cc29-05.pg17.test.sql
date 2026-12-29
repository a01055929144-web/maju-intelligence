\set ON_ERROR_STOP on
-- CC29-05: 매장 품목 요청사항 저장 RPC. CX-157 시험(store_member_order_test) 안에서 N3b 다음에 실행한다.
do $$ begin
  if current_database()<>'store_member_order_test' or current_setting('server_version_num')::int/10000<>17
    then raise exception 'cc29_05_disposable_pg17_required'; end if;
end $$;
\ir ../../docs/sql-drafts/2026-12-02-CC29-05-store-line-requests.sql

do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a constant uuid:='30000000-0000-4000-8000-000000000001';
  u constant uuid:='50000000-0000-4000-8000-000000000001'; p1 constant uuid:='60000000-0000-4000-8000-000000000001';
  p2 constant uuid:='60000000-0000-4000-8000-0000000000a2'; d constant date:='2099-04-10';
  o uuid; rev int; res jsonb; events_before int;
begin
  o:=(public.place_store_account_order(c,d,jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1),jsonb_build_object('productId',p2,'quantity',2)),gen_random_uuid(),null,null,'',a,u)->>'id')::uuid;
  rev:=(select revision from public.store_orders where id=o);
  select count(*) into events_before from public.store_order_change_events where order_id=o;

  -- 저장: 50자 이내, 기본 종류 product, 출처 store, revision·이벤트 불변
  res:=public.set_store_order_line_requests_v1(c,a,o,rev,jsonb_build_array(jsonb_build_object('productId',p1,'memo','  작은 것으로 부탁  ')));
  if (res->>'updated')::int<>1 or (res->>'skippedCompanyEdited')::int<>0 then raise exception 'cc29_05_save_%',res; end if;
  if not exists(select 1 from public.store_order_lines where order_id=o and product_id=p1 and line_memo='작은 것으로 부탁' and memo_kind='product' and memo_source='store')
    then raise exception 'cc29_05_not_saved'; end if;
  if (select revision from public.store_orders where id=o)<>rev or (select count(*) from public.store_order_change_events where order_id=o)<>events_before
    then raise exception 'cc29_05_side_effects'; end if;

  -- 같은 요청 다시 = 같은 상태(멱등), 빈 문자열 = 지움(세 칸 모두 null)
  perform public.set_store_order_line_requests_v1(c,a,o,rev,jsonb_build_array(jsonb_build_object('productId',p1,'memo','작은 것으로 부탁')));
  perform public.set_store_order_line_requests_v1(c,a,o,rev,jsonb_build_array(jsonb_build_object('productId',p1,'memo','')));
  if exists(select 1 from public.store_order_lines where order_id=o and product_id=p1 and (line_memo is not null or memo_kind is not null or memo_source is not null))
    then raise exception 'cc29_05_not_cleared'; end if;

  -- 51자·잘못된 종류·낡은 revision·다른 매장·없는 품목
  begin perform public.set_store_order_line_requests_v1(c,a,o,rev,jsonb_build_array(jsonb_build_object('productId',p1,'memo',repeat('가',51)))); raise exception 'cc29_05_long_missed';
  exception when raise_exception then if sqlerrm<>'line_request_invalid' then raise; end if; end;
  begin perform public.set_store_order_line_requests_v1(c,a,o,rev,jsonb_build_array(jsonb_build_object('productId',p1,'memo','x','kind','store_request'))); raise exception 'cc29_05_kind_missed';
  exception when raise_exception then if sqlerrm<>'line_request_invalid' then raise; end if; end;
  begin perform public.set_store_order_line_requests_v1(c,a,o,rev+1,'[]'::jsonb); raise exception 'cc29_05_revision_missed';
  exception when raise_exception then if sqlerrm<>'order_revision_conflict' then raise; end if; end;
  begin perform public.set_store_order_line_requests_v1(c,gen_random_uuid(),o,rev,'[]'::jsonb); raise exception 'cc29_05_account_missed';
  exception when raise_exception then if sqlerrm<>'order_not_found' then raise; end if; end;
  begin perform public.set_store_order_line_requests_v1(c,a,o,rev,jsonb_build_array(jsonb_build_object('productId',gen_random_uuid(),'memo','x'))); raise exception 'cc29_05_line_missed';
  exception when raise_exception then if sqlerrm<>'order_line_not_found' then raise; end if; end;

  -- 고객사가 직접 고친 메모는 덮어쓰지 않고 skipped 로 센다
  update public.store_order_lines set line_memo='고객사 메모', memo_kind='packing', memo_edited_by_user_id=u, memo_edited_at=now() where order_id=o and product_id=p2;
  res:=public.set_store_order_line_requests_v1(c,a,o,rev,jsonb_build_array(jsonb_build_object('productId',p2,'memo','매장이 덮어쓰기')));
  if (res->>'updated')::int<>0 or (res->>'skippedCompanyEdited')::int<>1
    or not exists(select 1 from public.store_order_lines where order_id=o and product_id=p2 and line_memo='고객사 메모' and memo_source is null)
    then raise exception 'cc29_05_company_memo_overwritten_%',res; end if;

  -- 잠금(취소 등 수정 불가 상태)이면 쓰지 않는다
  update public.store_orders set status='cancelled' where id=o;
  begin perform public.set_store_order_line_requests_v1(c,a,o,rev,jsonb_build_array(jsonb_build_object('productId',p1,'memo','x'))); raise exception 'cc29_05_lock_missed';
  exception when raise_exception then if sqlerrm not like 'order_locked_%' then raise; end if; end;
end $$;

do $$ begin
  if has_function_privilege('anon','public.set_store_order_line_requests_v1(uuid,uuid,uuid,integer,jsonb)','execute')
    or has_function_privilege('authenticated','public.set_store_order_line_requests_v1(uuid,uuid,uuid,integer,jsonb)','execute')
    or not has_function_privilege('service_role','public.set_store_order_line_requests_v1(uuid,uuid,uuid,integer,jsonb)','execute')
    then raise exception 'cc29_05_privileges'; end if;
end $$;

\ir ../../docs/sql-drafts/2026-12-02-CC29-05-store-line-requests.down.sql
do $$ begin
  if to_regprocedure('public.set_store_order_line_requests_v1(uuid,uuid,uuid,integer,jsonb)') is not null
    or exists(select 1 from information_schema.columns where table_schema='public' and table_name='store_order_lines' and column_name='memo_source')
    then raise exception 'cc29_05_down_incomplete'; end if;
end $$;
select 'cc29_05_store_line_requests_pg17_pass';
