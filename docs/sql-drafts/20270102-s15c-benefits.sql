begin;
set local lock_timeout='3s';
set local statement_timeout='30s';
alter table public.ad_store_benefits
  add column partner_membership_id uuid references public.partner_memberships(id) on delete set null,
  add column condition_text text check (char_length(condition_text)<=80 and condition_text !~ '[[:cntrl:]\u2028\u2029]');
create index ad_benefits_partner on public.ad_store_benefits(partner_membership_id) where partner_membership_id is not null;

create function public.list_partner_benefits_v1(p_company uuid,p_region text)
returns table(id uuid,partner_membership_id uuid,title text,condition_text text,starts_at timestamptz,ends_at timestamptz)
language sql stable security invoker set search_path=pg_catalog as $$
  select b.id,m.id,b.title,b.condition_text,b.starts_at,b.ends_at
  from public.partner_memberships m
  join public.ad_store_benefits b on b.partner_membership_id=m.id
  join public.ad_region_groups g on g.id=b.region_group_id
  where m.company_id=p_company and m.status='active'
    and (m.region=p_region or (m.category='ads' and m.region='*'))
    and p_region=any(g.districts) and g.all_dongs
    and (cardinality(g.company_ids)=0 or p_company=any(g.company_ids))
    and (now() at time zone 'Asia/Seoul')::date between m.starts_on and coalesce(m.ends_on,'infinity'::date)
    and b.enabled and b.approved_at is not null and b.starts_at<=now() and now()<b.ends_at
  order by b.ends_at,b.id
$$;
revoke all on function public.list_partner_benefits_v1(uuid,text) from public,anon,authenticated;
grant execute on function public.list_partner_benefits_v1(uuid,text) to service_role;
notify pgrst,'reload schema';
insert into public.admin_audit_logs(action,target_type,target_id,metadata)
values('db_migration_applied','table',null,jsonb_build_object('file','20270102-s15c-benefits.sql','actor',session_user,'before',false,'after',true,'reason','S-15c'));
commit;
