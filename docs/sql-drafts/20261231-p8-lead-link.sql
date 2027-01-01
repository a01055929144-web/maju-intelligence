-- P-8 draft only: one lead, many customers. The original pointer is never overwritten.
begin;
set local lock_timeout='3s';
set local statement_timeout='30s';

create table public.lead_customer_links(
  company_id uuid not null,
  lead_id uuid not null references public.business_permit_leads(id),
  customer_id uuid not null references public.normalized_customers(id),
  linked_at timestamptz not null default clock_timestamp(),
  primary key(company_id,lead_id,customer_id),
  unique(company_id,customer_id)
);
alter table public.lead_customer_links enable row level security;
revoke all on public.lead_customer_links from public,anon,authenticated;
grant select on public.lead_customer_links to service_role;

create function public.read_lead_customer_links_v2(p_company uuid,p_lead uuid,p_customer uuid)
returns table(lead_id uuid,customer_id uuid)
language sql stable security invoker set search_path=pg_catalog,public as $$
  select b.id,n.id from public.business_permit_leads b
    join public.normalized_customers n on n.company_id=b.company_id and n.id=b.matched_customer_id and n.duplicate_of is null
    where b.company_id=p_company and b.merged_into_lead_id is null and num_nonnulls(p_lead,p_customer)=1
      and (b.id=p_lead or n.id=p_customer)
  union
  select l.lead_id,l.customer_id from public.lead_customer_links l
    join public.business_permit_leads b on b.id=l.lead_id and b.company_id=l.company_id and b.merged_into_lead_id is null
    join public.normalized_customers n on n.id=l.customer_id and n.company_id=l.company_id and n.duplicate_of is null
    where l.company_id=p_company and num_nonnulls(p_lead,p_customer)=1 and (l.lead_id=p_lead or l.customer_id=p_customer)
$$;

create function public.lead_customer_candidates_v2(p_company uuid,p_lead uuid)
returns table(customer_id uuid,customer_name text,linked boolean)
language sql stable security invoker set search_path=pg_catalog,public as $$
  select n.id,n.customer_name,exists(select from public.read_lead_customer_links_v2(p_company,p_lead,null) x where x.customer_id=n.id)
    from public.business_permit_leads b join public.normalized_customers n on n.company_id=b.company_id
    where b.company_id=p_company and b.id=p_lead and b.merged_into_lead_id is null and n.duplicate_of is null
      and regexp_replace(b.business_number,'[^0-9]','','g') ~ '^[0-9]{10}$'
      and regexp_replace(b.business_number,'[^0-9]','','g')=regexp_replace(n.business_registration_number,'[^0-9]','','g')
      and not exists(select from public.business_permit_leads other where other.company_id=p_company
        and other.matched_customer_id=n.id and other.id<>b.id and other.merged_into_lead_id is null)
      and not exists(select from public.lead_customer_links l where l.company_id=p_company and l.customer_id=n.id and l.lead_id<>b.id)
    order by n.id
$$;

create function public.link_lead_customers_v2(p_company uuid,p_lead uuid,p_customers uuid[],p_actor_user uuid,p_actor_name text)
returns integer language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  before_ids uuid[];
  added uuid[];
begin
  if p_company is null or p_lead is null or coalesce(cardinality(p_customers),0) not between 1 and 200
    or cardinality(p_customers)<>(select count(distinct x) from unnest(p_customers) x) then
    raise exception 'lead_link_review_conflict';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('lead-link-review:'||p_company::text,0));
  perform b.id from public.business_permit_leads b where b.company_id=p_company and b.id=p_lead and b.merged_into_lead_id is null for update;
  if not found then raise exception 'lead_link_review_not_found'; end if;
  perform n.id from public.normalized_customers n where n.company_id=p_company and n.id=any(p_customers) order by n.id for update;
  if (select count(*) from public.lead_customer_candidates_v2(p_company,p_lead) c where c.customer_id=any(p_customers))<>cardinality(p_customers)
    then raise exception 'lead_link_review_conflict'; end if;
  select array(select customer_id from public.read_lead_customer_links_v2(p_company,p_lead,null) order by customer_id) into before_ids;
  with changes as (
    insert into public.lead_customer_links(company_id,lead_id,customer_id)
      select p_company,p_lead,x from unnest(p_customers) x where not x=any(before_ids)
      returning customer_id
  ) select array_agg(customer_id order by customer_id) into added from changes;
  if added is null then return 0; end if;
  insert into public.admin_audit_logs(actor_user_id,company_id,action,target_type,target_id,metadata)
    values(p_actor_user,p_company,'lead_customers_linked','lead',p_lead,jsonb_build_object(
      'actor',left(coalesce(p_actor_name,'관리자'),80),'before',before_ids,'after',before_ids||added,'reason','same_registration_number'));
  return cardinality(added);
end $$;
revoke all on function public.read_lead_customer_links_v2(uuid,uuid,uuid), public.lead_customer_candidates_v2(uuid,uuid),
  public.link_lead_customers_v2(uuid,uuid,uuid[],uuid,text) from public,anon,authenticated;
grant execute on function public.read_lead_customer_links_v2(uuid,uuid,uuid), public.lead_customer_candidates_v2(uuid,uuid),
  public.link_lead_customers_v2(uuid,uuid,uuid[],uuid,text) to service_role;
notify pgrst,'reload schema';
insert into public.admin_audit_logs(action,target_type,target_id,metadata)
values('db_migration_applied','table',null,jsonb_build_object('file','20261231-p8-lead-link.sql','actor',session_user,'before',false,'after',true,'reason','P-8'));
commit;
