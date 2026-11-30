-- CX-157 PR1 DOWN (R21-2 검토 반영: 사용 후에는 이력 보존 가드).
-- 변경 이력·멱등 기록·줄 작성자가 하나라도 있으면 실행을 거부한다. 이력을 버려야 한다면 대표가 폐기를 확인한 뒤
-- 같은 트랜잭션에서 `set local cx157.discard_history_confirmed = 'yes'`를 먼저 실행해야 한다(그 사실을 audit log에 남길 것).
begin;
set local lock_timeout = '3s';
do $$ begin
  if to_regprocedure('public.cx157_place_store_order_core_v2_inner(text,jsonb)') is null then raise exception 'cx157_not_applied'; end if;
  if coalesce(current_setting('cx157.discard_history_confirmed', true), '') <> 'yes' and (
    exists(select 1 from public.store_order_change_events)
    or exists(select 1 from public.store_order_request_results)
    or exists(select 1 from public.store_order_lines where added_by_member_id is not null or added_by_user_id is not null
      or updated_by_member_id is not null or updated_by_user_id is not null)
    or exists(select 1 from public.store_orders where needs_reconfirm))
  then raise exception 'cx157_down_refused_history_exists'; end if;
end $$;
-- 엔진 4곳의 최소금액 선검사 우회 표시를 원래 문장으로 되돌린다.
do $unpatch$
declare
  v_name text; v_oid oid; v_def text;
  v_dst constant text := $t$if v_policy = 'block' and coalesce(pg_catalog.current_setting('cx157.final_total_check', true), '') <> '1'$t$;
  v_src constant text := $s$if v_policy = 'block'$s$;
begin
  foreach v_name in array array['cx75_place_store_order_impl','cx75_place_store_member_order_impl',
    'cx75_place_store_catalog_order_core_v1_impl','cx75_place_store_account_order_impl'] loop
    select p.oid into v_oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = v_name;
    if v_oid is null then continue; end if;
    v_def := pg_get_functiondef(v_oid);
    if position(v_dst in v_def) > 0 then execute replace(v_def, v_dst, v_src); end if;
  end loop;
end $unpatch$;
drop function public.place_store_order_core_v2(text, jsonb);
alter function public.cx157_place_store_order_core_v2_inner(text, jsonb) rename to place_store_order_core_v2;
revoke all on function public.place_store_order_core_v2(text, jsonb) from public, anon, authenticated;
grant execute on function public.place_store_order_core_v2(text, jsonb) to service_role;
drop function public.store_open_order_state_v1(uuid, uuid, uuid, date);
drop function public.cx157_call_inner(text, jsonb, boolean);
drop function public.cx157_set_engine_result(boolean, uuid, uuid, uuid, uuid, jsonb);
drop function public.cx157_assert_final(uuid, uuid);
drop function public.cx157_recompute_order(uuid, uuid);
drop function public.cx157_order_lock_reason(uuid, uuid, text);
drop function public.cx157_delivery_day_ok(uuid, uuid, date);
drop function public.cx157_cutoff_passed(uuid, uuid, date);
drop function public.cx157_order_rules(uuid, uuid);
drop trigger store_orders_clear_reconfirm on public.store_orders;
drop function public.store_orders_clear_reconfirm();
drop table public.store_order_request_results;
drop table public.store_order_change_events;
drop index public.store_orders_one_open_per_store_day_uq;
alter table public.store_order_lines
  drop column added_by_member_id, drop column added_by_user_id, drop column added_at,
  drop column updated_by_member_id, drop column updated_by_user_id, drop column line_updated_at;
alter table public.store_orders drop column needs_reconfirm, drop column open_slot;
alter table public.store_order_settings drop column reconfirm_policy, drop column late_add_policy;
notify pgrst, 'reload schema';
commit;
