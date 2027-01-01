-- CRM-5 draft only. No backfill. Requires D3 and the existing sales tables.
begin;
set local lock_timeout = '5s';
set local statement_timeout='30s';

create table public.crm_notes(
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  source_kind text not null check(source_kind in ('store-inquiry','partner-referral','lead-action')),
  source_id uuid not null,
  body text not null check(length(btrim(body)) between 1 and 2000),
  created_by uuid not null,
  created_at timestamptz not null default clock_timestamp()
);
create index crm_notes_subject on public.crm_notes(company_id,source_kind,source_id,created_at,id);
create table public.crm_subject_links(
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  source_kind text not null check(source_kind in ('store-inquiry','partner-referral','lead-action')),
  source_id uuid not null,
  lead_id uuid references public.business_permit_leads(id),
  customer_id uuid references public.normalized_customers(id),
  store_account_id uuid references public.store_accounts(id),
  method text not null check(method in ('manual','suggested_confirmed')),
  linked_by uuid not null,
  linked_at timestamptz not null default clock_timestamp(),
  check(num_nonnulls(lead_id,customer_id,store_account_id)>0),
  unique(company_id,source_kind,source_id)
);
create index crm_subject_lead on public.crm_subject_links(company_id,lead_id);
create index crm_subject_customer on public.crm_subject_links(company_id,customer_id);
create index crm_subject_store on public.crm_subject_links(company_id,store_account_id);
alter table public.crm_notes enable row level security;
alter table public.crm_subject_links enable row level security;
revoke all on public.crm_notes,public.crm_subject_links from public,anon,authenticated,service_role;

-- No authenticated table access. Session identity is checked in the server route;
-- recheck the active membership and every object in the same transaction.
create function public.crm_subject_v1(p_company uuid,p_actor uuid,p_kind text,p_source uuid,p_op text,
  p_body text default null,p_lead uuid default null,p_customer uuid default null,p_store uuid default null,
  p_method text default null,p_consent boolean default false,p_link uuid default null,p_store_key text default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
  src_name text; phone_key text; reg text; district text; src_lead uuid; src_key text;
  current_link public.crm_subject_links%rowtype;
  candidates jsonb; note_id uuid; account_customer uuid; original_customer uuid; lead_reg text; customer_reg text;
begin
  perform 1 from public.company_members where company_id=p_company and user_id=p_actor and status='active' for share;
  if not found then raise exception 'crm_denied'; end if;
  if p_kind='store-inquiry' then
    select store_name,phone,to_jsonb(i)->>'business_number',to_jsonb(i)->>'district' into src_name,phone_key,reg,district
      from public.store_inquiries i where i.company_id=p_company and i.id=p_source and i.consent_at is not null and i.status in ('new','contacted') for update;
  elsif p_kind='partner-referral' then
    select store_name,contact_phone,store_key,to_jsonb(r)->>'business_number',to_jsonb(r)->>'district' into src_name,phone_key,src_key,reg,district
      from public.partner_referrals r where r.target_company_id=p_company and r.id=p_source and r.consent_at is not null
        and r.refused_at is null and r.relationship_ended_at is null and r.status in ('accepted','contacted','quoted','first_trade') for update;
    if p_op<>'unlink' and (src_key is null or src_key is distinct from p_store_key) then raise exception 'crm_denied'; end if;
  elsif p_kind='lead-action' then
    select b.business_name,b.phone,b.business_number,b.id,split_part(b.address,' ',1)||' '||split_part(b.address,' ',2)
      into src_name,phone_key,reg,src_lead,district from public.lead_actions a
      join public.business_permit_leads b on b.company_id=a.company_id and b.id=a.lead_id
      where a.company_id=p_company and a.id=p_source and a.voided_at is null and b.merged_into_lead_id is null for update of a;
  else raise exception 'crm_denied'; end if;
  if not found then raise exception 'crm_denied'; end if;

  select * into current_link from public.crm_subject_links
    where company_id=p_company and source_kind=p_kind and source_id=p_source for update;
  if p_op='note' then
    if nullif(btrim(p_body),'') is null or length(p_body)>2000 then raise exception 'crm_invalid'; end if;
    insert into public.crm_notes(company_id,source_kind,source_id,body,created_by)
      values(p_company,p_kind,p_source,btrim(p_body),p_actor) returning id into note_id;
    insert into public.admin_audit_logs(actor_user_id,company_id,action,target_type,target_id,metadata)
      values(p_actor,p_company,'crm_note_created',p_kind,p_source,jsonb_build_object('noteId',note_id,'reason','manual_note'));
    return jsonb_build_object('id',note_id);
  elsif p_op='unlink' then
    if p_link is null or current_link.id is distinct from p_link then raise exception 'crm_conflict'; end if;
    delete from public.crm_subject_links where id=p_link and company_id=p_company;
    insert into public.admin_audit_logs(actor_user_id,company_id,action,target_type,target_id,metadata)
      values(p_actor,p_company,'crm_unlinked',p_kind,p_source,jsonb_build_object('before',to_jsonb(current_link),'after',null,'reason','manual_unlink'));
    return '{"ok":true}';
  elsif p_op is null or p_op not in ('read','link') then raise exception 'crm_invalid'; end if;

  phone_key:=regexp_replace(phone_key,'[^0-9]','','g');
  if length(phone_key) not between 9 and 11 then phone_key:=null; end if;
  reg:=regexp_replace(reg,'[^0-9]','','g');
  if length(reg)<>10 then reg:=null; end if;
  if district !~ '^[가-힣]+(시|도) [가-힣]+[시군구]$' then district:=null; end if;
  with owners as (
    select distinct s.id,s.customer_id from public.store_accounts s
    join public.store_profile_members m on m.store_profile_id=s.store_profile_id and m.role='owner' and m.status='active'
    join public.app_users u on u.id=m.auth_user_id
    where s.company_id=p_company and s.status='active' and regexp_replace(u.phone,'[^0-9]','','g')=phone_key
  ), pool as (
    select 'store' kind,o.id,n.customer_name label,1 priority from owners o
      join public.normalized_customers n on n.company_id=p_company and n.id=o.customer_id and n.duplicate_of is null
    union all
    select 'customer',n.id,n.customer_name,case
      when exists(select from owners o where o.customer_id=n.id) then 2
      when phone_key in (regexp_replace(n.phone,'[^0-9]','','g'),regexp_replace(n.owner_mobile,'[^0-9]','','g')) then 4
      when reg=regexp_replace(n.business_registration_number,'[^0-9]','','g') then 5
      when split_part(n.address,' ',1)||' '||split_part(n.address,' ',2)=district
        and length(btrim(src_name))>=2 and strpos(replace(n.customer_name,' ',''),replace(src_name,' ',''))>0 then 6 end
      from public.normalized_customers n where n.company_id=p_company and n.duplicate_of is null
    union all
    select 'lead',b.id,b.business_name,case
      when exists(select from owners o where o.customer_id=b.matched_customer_id) then 3
      when regexp_replace(b.phone,'[^0-9]','','g')=phone_key then 4
      when regexp_replace(b.business_number,'[^0-9]','','g')=reg then 5
      when split_part(b.address,' ',1)||' '||split_part(b.address,' ',2)=district
        and length(btrim(src_name))>=2 and strpos(replace(b.business_name,' ',''),replace(src_name,' ',''))>0 then 6 end
      from public.business_permit_leads b where b.company_id=p_company and b.merged_into_lead_id is null
  ), ranked as (select * from pool where priority is not null order by priority,kind,id limit 3)
  select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'id',id,'name',label,'reason',
    case when priority<=3 then 'owner' when priority=4 then 'phone' when priority=5 then 'business' else 'district_name' end)
    order by priority,kind,id),'[]') into candidates from ranked;
  if p_op='read' then
    return jsonb_build_object('enabled',true,'candidates',candidates,'link',case when current_link.id is not null then
      jsonb_build_object('id',current_link.id,'leadId',current_link.lead_id,'customerId',current_link.customer_id,'storeAccountId',current_link.store_account_id,'method',current_link.method) end,
      'notes',(select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'body',n.body,'createdAt',n.created_at) order by n.created_at,n.id),'[]')
      from public.crm_notes n where n.company_id=p_company and n.source_kind=p_kind and n.source_id=p_source));
  end if;

  if p_consent is not true or p_method is null or p_method not in ('manual','suggested_confirmed')
    or num_nonnulls(p_lead,p_customer,p_store)=0 then raise exception 'crm_invalid'; end if;
  if current_link.id is not null then raise exception 'crm_conflict'; end if;
  if src_lead is not null then p_lead:=coalesce(p_lead,src_lead); end if;
  if p_lead is not null then
    select matched_customer_id,regexp_replace(business_number,'[^0-9]','','g') into original_customer,lead_reg
      from public.business_permit_leads where company_id=p_company and id=p_lead and merged_into_lead_id is null for share;
    if not found or (src_lead is not null and src_lead<>p_lead) then raise exception 'crm_denied'; end if;
  end if;
  if p_store is not null then
    select customer_id into account_customer from public.store_accounts where id=p_store and company_id=p_company and status='active' for share;
    if not found or (p_customer is not null and account_customer is distinct from p_customer) then raise exception 'crm_denied'; end if;
  end if;
  if coalesce(p_customer,account_customer) is not null then
    select regexp_replace(business_registration_number,'[^0-9]','','g') into customer_reg from public.normalized_customers
      where id=coalesce(p_customer,account_customer) and company_id=p_company and duplicate_of is null for share;
    if not found then raise exception 'crm_denied'; end if;
    if p_lead is not null and original_customer is distinct from coalesce(p_customer,account_customer)
      and (length(coalesce(lead_reg,''))<>10 or lead_reg is distinct from customer_reg) then raise exception 'crm_invalid'; end if;
  end if;
  if reg is not null and ((customer_reg is not null and reg<>customer_reg) or (lead_reg is not null and reg<>lead_reg)) then
    raise exception 'crm_invalid';
  end if;
  if p_lead is not null and coalesce(p_customer,account_customer) is not null and exists (
    select from public.business_permit_leads other where other.company_id=p_company
      and other.id<>p_lead and other.matched_customer_id=coalesce(p_customer,account_customer) and other.merged_into_lead_id is null
  ) then raise exception 'crm_conflict'; end if;
  if p_method='suggested_confirmed' and exists(
    select from (values ('lead',p_lead),('customer',p_customer),('store',p_store)) v(kind,id)
    where v.id is not null and (v.kind<>'lead' or src_lead is null) and not candidates @> jsonb_build_array(jsonb_build_object('kind',v.kind,'id',v.id))
  ) then raise exception 'crm_invalid'; end if;
  insert into public.crm_subject_links(company_id,source_kind,source_id,lead_id,customer_id,store_account_id,method,linked_by)
    values(p_company,p_kind,p_source,p_lead,p_customer,p_store,p_method,p_actor) returning * into current_link;
  insert into public.admin_audit_logs(actor_user_id,company_id,action,target_type,target_id,metadata)
    values(p_actor,p_company,'crm_linked',p_kind,p_source,jsonb_build_object('before',null,'after',to_jsonb(current_link),'reason',p_method));
  return jsonb_build_object('ok',true,'linkId',current_link.id);
end $$;
revoke all on function public.crm_subject_v1(uuid,uuid,text,uuid,text,text,uuid,uuid,uuid,text,boolean,uuid,text) from public,anon,authenticated;
grant execute on function public.crm_subject_v1(uuid,uuid,text,uuid,text,text,uuid,uuid,uuid,text,boolean,uuid,text) to service_role;
insert into public.admin_audit_logs(action,target_type,target_id,metadata)
values('db_migration_applied','table',null,jsonb_build_object('file','20270101-crm-5-subjects.sql','actor',session_user,'reason','CRM-5'));
notify pgrst,'reload schema';
commit;
