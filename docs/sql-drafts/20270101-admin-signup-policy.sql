-- #2842 승인·적용 후 검토용. 파일럿 값과 기존 메모는 건드리지 않는다.
begin;
set local lock_timeout = '5s';

create function public.admin_set_signup_price_v1(p_company uuid, p_actor uuid, p_enabled boolean, p_expected boolean)
returns boolean language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  previous boolean;
begin
  if not exists (select 1 from public.app_users where id=p_actor and role='maju_super_admin'
    and status='active' and not must_change_password for share) then
    raise insufficient_privilege using message='signup_policy_forbidden';
  end if;
  if p_enabled is null or p_expected is null then raise exception 'signup_policy_invalid'; end if;
  perform 1 from public.companies where id=p_company for update;
  if not found then raise exception 'signup_policy_company_missing'; end if;
  select open_on_signup into previous from public.company_store_price_policy where company_id=p_company for update;
  previous := coalesce(previous,false);
  if previous is distinct from p_expected then raise exception 'signup_policy_stale'; end if;
  if previous = p_enabled then return previous; end if;

  insert into public.company_store_price_policy(company_id,open_on_signup)
    values(p_company,p_enabled)
    on conflict(company_id) do update set open_on_signup=excluded.open_on_signup, updated_at=now();
  insert into public.admin_audit_logs(actor_user_id,company_id,action,target_type,target_id,metadata)
    values(p_actor,p_company,'store_price_signup_changed','company',p_company,
      jsonb_build_object('before',previous,'after',p_enabled));
  return p_enabled;
end;
$$;
revoke all on function public.admin_set_signup_price_v1(uuid,uuid,boolean,boolean) from public, anon, authenticated;
grant execute on function public.admin_set_signup_price_v1(uuid,uuid,boolean,boolean) to service_role;
commit;
