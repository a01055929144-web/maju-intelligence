-- DRAFT: disposable PG17 only; requires CX162, CX46c and #2062 applied in that isolated DB.
-- No production activation. Unsupported direct/service-role writers fail closed.
begin;
set local lock_timeout='3s';
set local statement_timeout='30s';
create schema cx62_assignment_boundary_09;
revoke all on schema cx62_assignment_boundary_09 from public,anon,authenticated,service_role;
create table cx62_assignment_boundary_09.rollback_sql(seq bigserial primary key, statement text not null);
do $preflight$
declare r record; role_name text; acl record;
begin
 if current_setting('server_version_num')::int not between 170000 and 179999
 or to_regprocedure('public.write_route_plan_confirmation(uuid,text,date,jsonb,text,boolean)') is null
 or to_regprocedure('public.reverse_dispatched_store_order_v1(uuid,uuid,integer,text,uuid,uuid,text)') is null
 then raise exception 'assignment_boundary_dependencies_missing'; end if;
 -- Unknown security-definer entry points could bypass table ACLs: refuse, never silently allow.
 for r in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.prosecdef and p.prokind='f'
 and p.prosrc ~ '(delivery_route_stops|route_plan_confirmations|route_plan_customer_assignments|write_route_plan_confirmation)'
 loop raise exception 'assignment_boundary_unreviewed_definer: %',r.signature; end loop;
 for r in select c.oid,c.relowner,c.relname,c.relacl from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relname in ('delivery_route_stops','route_plan_confirmations','route_plan_customer_assignments')
 loop
  if pg_has_role('service_role',r.relowner,'MEMBER') then raise exception 'assignment_boundary_service_owns_table'; end if;
  for acl in select * from aclexplode(coalesce(r.relacl,acldefault('r',r.relowner)))
   where privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE') and
   (grantee=0 or grantee in(select oid from pg_roles where rolname in ('service_role','anon','authenticated')))
  loop
   role_name:=case when acl.grantee=0 then 'PUBLIC' else quote_ident(pg_get_userbyid(acl.grantee)) end;
   insert into cx62_assignment_boundary_09.rollback_sql(statement) values(format('grant %s on public.%I to %s%s',
    acl.privilege_type,r.relname,role_name,case when acl.is_grantable then ' with grant option' else '' end));
  end loop;
  execute format('revoke insert,update,delete,truncate on public.%I from public,anon,authenticated,service_role',r.relname);
  if exists(select 1 from pg_attribute a where a.attrelid=r.oid and a.attnum>0 and not a.attisdropped
   and (has_column_privilege('service_role',r.oid,a.attnum,'INSERT') or has_column_privilege('service_role',r.oid,a.attnum,'UPDATE')))
  then raise exception 'assignment_boundary_inherited_column_privilege'; end if;
  if has_table_privilege('service_role',r.oid,'INSERT') or has_table_privilege('service_role',r.oid,'UPDATE')
   or has_table_privilege('service_role',r.oid,'DELETE') or has_table_privilege('service_role',r.oid,'TRUNCATE')
  then raise exception 'assignment_boundary_inherited_write_privilege'; end if;
 end loop;
 if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public'
  and c.relname in ('delivery_route_stops','route_plan_confirmations','route_plan_customer_assignments'))<>3
 then raise exception 'assignment_boundary_dependencies_missing'; end if;
end $preflight$;
create function cx62_assignment_boundary_09.lock_day(p_company uuid,p_date date)
returns void language plpgsql set search_path='' as $lock$
declare r record;
begin
 if p_company is null or p_date is null then raise exception 'assignment_boundary_invalid_scope'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_company::text||':'||p_date::text,0));
 -- Coarse one-company/day boundary: every existing order scope is collected before mutation.
 for r in select distinct customer_id from public.store_orders where company_id=p_company and delivery_date=p_date order by customer_id loop
  perform pg_advisory_xact_lock(hashtextextended(p_company::text||':'||r.customer_id::text||':'||p_date::text,0));
 end loop;
 perform 1 from public.store_orders where company_id=p_company and delivery_date=p_date order by id for update;
end $lock$;
create function public.write_route_plan_confirmation_locked_09(
 p_company_id uuid,p_driver_name text,p_route_date date,p_customer_ids jsonb,p_confirmed_by text,p_append boolean default false)
returns void language plpgsql security definer set search_path='' as $write$
begin
 perform cx62_assignment_boundary_09.lock_day(p_company_id,p_route_date);
 if jsonb_typeof(p_customer_ids) is distinct from 'array' then raise exception 'assignment_boundary_invalid_scope'; end if;
 if exists(select 1 from public.store_orders o where o.company_id=p_company_id and o.delivery_date=p_route_date
  and o.status='cancelled' and p_customer_ids ? o.customer_id::text)
 then raise exception 'assignment_boundary_cancelled_order'; end if;
 perform public.write_route_plan_confirmation(p_company_id,p_driver_name,p_route_date,p_customer_ids,p_confirmed_by,p_append);
end $write$;
create function public.reverse_unassigned_store_order_09(
 p_company_id uuid,p_order_id uuid,p_expected_revision integer,p_reason text,p_idempotency_key uuid,p_actor_user_id uuid,p_actor_name text)
returns jsonb language plpgsql security definer set search_path='' as $reverse$
declare initial public.store_orders%rowtype; current_order public.store_orders%rowtype;
begin
 select * into strict initial from public.store_orders where company_id=p_company_id and id=p_order_id;
 perform cx62_assignment_boundary_09.lock_day(p_company_id,initial.delivery_date);
 select * into strict current_order from public.store_orders where company_id=p_company_id and id=p_order_id for update;
 if (current_order.customer_id,current_order.delivery_date) is distinct from (initial.customer_id,initial.delivery_date)
 then raise exception 'assignment_boundary_state_conflict'; end if;
 if exists(select 1 from public.delivery_route_stops s where s.company_id=p_company_id and
  (s.order_id=p_order_id or (s.customer_id=current_order.customer_id and s.route_date=current_order.delivery_date)
   or s.document_id in(select id from public.business_documents where company_id=p_company_id and source_type='order' and source_id=p_order_id)))
 or exists(select 1 from public.route_plan_customer_assignments a where a.company_id=p_company_id
  and a.customer_id=current_order.customer_id and a.route_date=current_order.delivery_date)
 or exists(select 1 from public.route_plan_confirmations r where r.company_id=p_company_id
  and r.route_date=current_order.delivery_date and r.customer_ids ? current_order.customer_id::text)
 then raise exception 'assignment_boundary_assigned_order'; end if;
 return public.reverse_dispatched_store_order_v1(p_company_id,p_order_id,p_expected_revision,p_reason,p_idempotency_key,p_actor_user_id,p_actor_name);
end $reverse$;
revoke all on function cx62_assignment_boundary_09.lock_day(uuid,date) from public,anon,authenticated,service_role;
revoke all on function public.write_route_plan_confirmation_locked_09(uuid,text,date,jsonb,text,boolean) from public,anon,authenticated;
revoke all on function public.reverse_unassigned_store_order_09(uuid,uuid,integer,text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.write_route_plan_confirmation_locked_09(uuid,text,date,jsonb,text,boolean) to service_role;
grant execute on function public.reverse_unassigned_store_order_09(uuid,uuid,integer,text,uuid,uuid,text) to service_role;
-- Old invoker RPC cannot write revoked tables. Old reversal RPC must not bypass the new guard.
do $acl$
declare f regprocedure; a record; recipient text;
begin
 f:='public.reverse_dispatched_store_order_v1(uuid,uuid,integer,text,uuid,uuid,text)'::regprocedure;
 for a in select * from aclexplode(coalesce((select proacl from pg_proc where oid=f),acldefault('f',(select proowner from pg_proc where oid=f))))
 where grantee=0 or grantee in(select oid from pg_roles where rolname in('service_role','anon','authenticated'))
 loop
  recipient:=case when a.grantee=0 then 'PUBLIC' else quote_ident(pg_get_userbyid(a.grantee)) end;
  insert into cx62_assignment_boundary_09.rollback_sql(statement) values(format('grant execute on function %s to %s%s',f,recipient,case when a.is_grantable then ' with grant option' else '' end));
 end loop;
 execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
 if has_function_privilege('service_role',f,'EXECUTE') then raise exception 'assignment_boundary_inherited_rpc_privilege'; end if;
end $acl$;
notify pgrst,'reload schema';
commit;
