-- CX-157 PR1 DOWN. 줄 작성자·변경 이력 데이터는 사라진다(주문·줄 자체는 그대로).
begin;
set local lock_timeout = '3s';
do $$ begin
  if to_regprocedure('public.cx157_place_store_order_core_v2_inner(text,jsonb)') is null then raise exception 'cx157_not_applied'; end if;
end $$;
drop function public.place_store_order_core_v2(text, jsonb);
alter function public.cx157_place_store_order_core_v2_inner(text, jsonb) rename to place_store_order_core_v2;
revoke all on function public.place_store_order_core_v2(text, jsonb) from public, anon, authenticated;
grant execute on function public.place_store_order_core_v2(text, jsonb) to service_role;
drop function public.store_open_order_state_v1(uuid, uuid, uuid, date);
drop function public.cx157_call_inner(text, jsonb);
drop function public.cx157_recompute_order(uuid, uuid);
drop function public.cx157_cutoff_passed(uuid, uuid, date);
drop function public.cx157_order_rules(uuid, uuid);
drop trigger store_orders_clear_reconfirm on public.store_orders;
drop function public.store_orders_clear_reconfirm();
drop table public.store_order_change_events;
drop index public.store_orders_one_open_per_store_day_uq;
alter table public.store_order_lines
  drop column added_by_member_id, drop column added_by_user_id, drop column added_at,
  drop column updated_by_member_id, drop column updated_by_user_id, drop column line_updated_at;
alter table public.store_orders drop column needs_reconfirm, drop column open_slot;
alter table public.store_order_settings drop column reconfirm_policy, drop column late_add_policy;
notify pgrst, 'reload schema';
commit;
