begin;
set local lock_timeout='3s';
set local statement_timeout='30s';

create function public.manage_partner_benefit_v1(
  p_actor uuid, p_company uuid, p_region text, p_category text,
  p_membership uuid, p_benefit uuid, p_condition text
) returns text language plpgsql security invoker set search_path=pg_catalog as $$
declare
  member_id uuid;
  area text;
  kind text;
begin
  perform 1 from public.app_users where id=p_actor and role='maju_super_admin' and status='active' for share;
  if not found then return 'forbidden'; end if;
  perform 1 from public.companies where id=p_company and company_kind<>'internal' for share;
  if not found then return 'invalid'; end if;

  if p_membership is null and p_benefit is null then
    insert into public.partner_memberships(company_id,region,category,actor,created_by)
      values(p_company,p_region,p_category,p_actor::text,p_actor::text)
      on conflict do nothing returning id into member_id;
    if not found then return 'duplicate'; end if;
    -- D1 trigger records the registration actor.
  else
    select region,category into area,kind from public.partner_memberships
      where id=p_membership and company_id=p_company and status='active'
        and starts_on<=(now() at time zone 'Asia/Seoul')::date for share;
    if not found or nullif(btrim(p_condition),'') is null then return 'invalid'; end if;
    perform 1 from public.ad_store_benefits b join public.ad_region_groups g on g.id=b.region_group_id
      where b.id=p_benefit and g.all_dongs and p_company=any(g.company_ids)
        and (kind='ads' or area=any(g.districts)) for share of g for update of b;
    if not found then return 'invalid'; end if;
    update public.ad_store_benefits set partner_membership_id=p_membership,condition_text=p_condition
      where id=p_benefit and partner_membership_id is null;
    if not found then return 'duplicate'; end if;
    insert into public.admin_audit_logs(actor_user_id,company_id,action,target_type,target_id,metadata)
      values(p_actor,p_company,'partner_benefit_linked','ad_store_benefits',p_benefit,
        jsonb_build_object('membership',p_membership));
  end if;
  return 'ok';
end $$;
revoke all on function public.manage_partner_benefit_v1(uuid,uuid,text,text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.manage_partner_benefit_v1(uuid,uuid,text,text,uuid,uuid,text) to service_role;
insert into public.admin_audit_logs(action,target_type,metadata)
values('db_migration_applied','function','{"file":"20270102-r32-partner.sql"}');
commit;

