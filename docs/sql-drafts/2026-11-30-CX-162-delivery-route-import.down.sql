begin;
revoke all on function public.confirm_delivery_route_import(uuid,text,text,date,jsonb,jsonb,jsonb,text) from service_role;
drop function public.confirm_delivery_route_import(uuid,text,text,date,jsonb,jsonb,jsonb,text);
revoke all on function public.write_route_plan_confirmation(uuid,text,date,jsonb,text,boolean) from service_role;
drop function public.write_route_plan_confirmation(uuid,text,date,jsonb,text,boolean);
lock table public.delivery_route_import_rows,
  public.delivery_route_import_match_memory,
  public.route_plan_customer_assignments,
  public.delivery_route_import_batches in access exclusive mode;
do $$ begin
  if exists(select 1 from public.delivery_route_import_batches limit 1)
    or exists(select 1 from public.delivery_route_import_rows limit 1)
    or exists(select 1 from public.delivery_route_import_match_memory limit 1)
    or exists(select 1 from public.route_plan_customer_assignments limit 1) then
    raise exception 'refuse CX-162 down migration with import history';
  end if;
end $$;
drop table if exists public.delivery_route_import_match_memory;
drop table if exists public.delivery_route_import_rows;
drop table if exists public.delivery_route_import_batches;
drop table if exists public.route_plan_customer_assignments;
commit;
