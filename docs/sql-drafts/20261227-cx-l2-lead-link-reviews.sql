-- DRAFT ONLY CX-L2. Review ambiguous signup/customer links; no automatic matching rule is added.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

do $$ begin
  if to_regprocedure('public.finalize_store_signup_v1(uuid,uuid,text,uuid)') is null
    or to_regclass('public.store_signup_lead_finalizations') is null
    or to_regclass('public.admin_audit_logs') is null then
    raise exception 'lead_link_reviews_dependencies_missing';
  end if;
end $$;

create or replace function public.list_lead_link_reviews_v1(p_company uuid)
returns table(
  "reviewType" text, "customerId" uuid, "customerName" text, "storeAccountId" uuid,
  "blockedReason" text, candidates jsonb
)
language sql security invoker set search_path = public, pg_temp as $$
  with signup as (
    select 'store_signup_review'::text review_type, a.customer_id, coalesce(n.customer_name, '') customer_name,
      f.store_account_id, null::text blocked_reason, f.result->'candidateIds' candidate_ids
    from public.store_signup_lead_finalizations f
    join public.store_accounts a on a.company_id=f.company_id and a.id=f.store_account_id
    join public.normalized_customers n on n.company_id=a.company_id and n.id=a.customer_id
    where f.company_id=p_company and f.result->>'match' in ('ambiguous','conflict')
      and exists (
        select 1 from public.lead_actions la
        where la.company_id=f.company_id and la.action_type='store_signup_review' and la.voided_at is null
          and f.result->'candidateIds' ? la.lead_id::text
      )
  ), customer_groups as (
    select la.memo, la.created_at,
      split_part(split_part(la.memo, '거래처: ', 2), ' · 후보:', 1) customer_name,
      jsonb_agg(to_jsonb(la.lead_id::text) order by la.lead_id) candidate_ids
    from public.lead_actions la
    where la.company_id=p_company and la.action_type='customer_link_review' and la.voided_at is null
    group by la.memo, la.created_at
  ), customer_reviews as (
    select 'customer_link_review'::text review_type,
      case when count(n.id)=1 then (array_agg(n.id order by n.id))[1] end customer_id, g.customer_name, null::uuid store_account_id,
      case when count(n.id)=1 then null else 'ambiguous_customer' end blocked_reason, g.candidate_ids
    from customer_groups g
    left join public.normalized_customers n on n.company_id=p_company and n.duplicate_of is null
      and coalesce(nullif(btrim(n.business_name),''),n.customer_name)=g.customer_name
    group by g.memo,g.created_at,g.customer_name,g.candidate_ids
  ), reviews as (
    select * from signup union all select * from customer_reviews
  )
  select r.review_type, r.customer_id, r.customer_name, r.store_account_id, r.blocked_reason,
    coalesce(jsonb_agg(jsonb_build_object(
      'id',b.id,'name',coalesce(b.business_name,''),'address',coalesce(b.address,''),'status',coalesce(b.status,''),
      'latitude',b.latitude,'longitude',b.longitude
    ) order by b.id) filter(where b.id is not null),'[]'::jsonb)
  from reviews r
  left join lateral jsonb_array_elements_text(r.candidate_ids) candidate(id) on true
  left join public.business_permit_leads b on b.company_id=p_company and b.id=candidate.id::uuid and b.merged_into_lead_id is null
  group by r.review_type,r.customer_id,r.customer_name,r.store_account_id,r.blocked_reason
  order by r.review_type,r.customer_name;
$$;

create or replace function public.resolve_lead_link_review_v1(
  p_company uuid, p_lead uuid, p_customer uuid, p_actor_user uuid, p_actor_name text
)
returns table(lead_id uuid, customer_id uuid, review_type text)
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  v_lead public.business_permit_leads%rowtype;
  v_customer public.normalized_customers%rowtype;
  v_type text;
  v_store_account uuid;
  v_candidate_ids uuid[];
  v_memo text;
  v_created_at timestamptz;
  v_profile jsonb := '{}';
  v_business text;
  v_phone text;
  v_mobile text;
  v_store_phone text;
begin
  perform pg_advisory_xact_lock(hashtextextended('lead-link-review:'||p_company::text,0));
  select * into v_lead from public.business_permit_leads
    where company_id=p_company and id=p_lead and merged_into_lead_id is null for update;
  select * into v_customer from public.normalized_customers
    where company_id=p_company and id=p_customer and duplicate_of is null for share;
  if v_lead.id is null or v_customer.id is null then raise exception 'lead_link_review_not_found'; end if;

  select f.store_account_id, array(select jsonb_array_elements_text(f.result->'candidateIds')::uuid order by 1)
    into v_store_account,v_candidate_ids
  from public.store_signup_lead_finalizations f
  join public.store_accounts a on a.company_id=f.company_id and a.id=f.store_account_id and a.customer_id=p_customer
  where f.company_id=p_company and f.result->>'match' in ('ambiguous','conflict') and f.result->'candidateIds' ? p_lead::text
    and exists(select 1 from public.lead_actions la where la.company_id=p_company and la.lead_id=p_lead
      and la.action_type='store_signup_review' and la.voided_at is null)
  limit 1;
  if v_store_account is not null then
    v_type := 'store_signup_review';
  else
    select la.memo,la.created_at into v_memo,v_created_at from public.lead_actions la
      where la.company_id=p_company and la.lead_id=p_lead and la.action_type='customer_link_review' and la.voided_at is null
      order by la.created_at desc limit 1 for update;
    if v_memo is null then raise exception 'lead_link_review_not_found'; end if;
    if (select count(*) from public.normalized_customers n where n.company_id=p_company and n.duplicate_of is null
          and coalesce(nullif(btrim(n.business_name),''),n.customer_name)=split_part(split_part(v_memo,'거래처: ',2),' · 후보:',1)) <> 1
      or coalesce(nullif(btrim(v_customer.business_name),''),v_customer.customer_name)
        <>split_part(split_part(v_memo,'거래처: ',2),' · 후보:',1) then
      insert into public.admin_audit_logs(actor_user_id,company_id,action,target_type,target_id,metadata)
        values(p_actor_user,p_company,'lead_link_review_blocked','lead',p_lead,jsonb_build_object('reason','ambiguous_customer','customerId',p_customer));
      raise exception 'lead_link_review_ambiguous_customer';
    end if;
    select coalesce(array_agg(la.lead_id order by la.lead_id),'{}') into v_candidate_ids from public.lead_actions la
      where la.company_id=p_company and la.action_type='customer_link_review' and la.voided_at is null
        and la.memo=v_memo and la.created_at=v_created_at;
    v_type := 'customer_link_review';
  end if;
  if not p_lead=any(v_candidate_ids) then raise exception 'lead_link_review_not_found'; end if;
  if v_lead.matched_customer_id is not null and v_lead.matched_customer_id<>p_customer then
    raise exception 'lead_link_review_conflict';
  end if;

  v_business:=regexp_replace(coalesce(v_customer.business_registration_number,''),'\D','','g');
  if v_business !~ '^\d{10}$' or v_business ~ '^(\d)\1{9}$' then v_business:=null; end if;
  v_phone:=nullif(regexp_replace(coalesce(v_customer.phone,''),'\D','','g'),'');
  v_mobile:=regexp_replace(coalesce(v_customer.owner_mobile,''),'\D','','g');
  if v_mobile !~ '^010[0-9]{8}$' then v_mobile:=null; end if;
  v_store_phone:=case when v_phone ~ '^(02[0-9]{7,8}|070[0-9]{8}|0(3[1-3]|4[1-4]|5[1-5]|6[1-4])[0-9]{7,8})$' then v_phone end;
  if v_type='store_signup_review' then
    select to_jsonb(p) into v_profile from public.store_accounts a join public.store_profiles p on p.id=(to_jsonb(a)->>'store_profile_id')::uuid
      where a.company_id=p_company and a.id=v_store_account;
  end if;
  update public.business_permit_leads b set
    matched_customer_id=p_customer, matched_customer_at=coalesce(b.matched_customer_at,clock_timestamp()),
    matched_customer_method=case when v_type='store_signup_review' then 'store_signup' else 'customer_link' end,
    matched_customer_confidence=100, status=case when v_type='customer_link_review' then '기존 거래처' else b.status end,
    representative_name=coalesce(nullif(btrim(b.representative_name),''),nullif(v_profile->>'representative_name',''),nullif(v_customer.representative_name,'')),
    owner_mobile_phone=coalesce(nullif(btrim(b.owner_mobile_phone),''),v_mobile),
    business_number=coalesce(nullif(btrim(b.business_number),''),case when v_business is not null and not exists(
      select 1 from public.business_permit_leads x where x.company_id=p_company and x.id<>p_lead and regexp_replace(coalesce(x.business_number,''),'\D','','g')=v_business
    ) then v_business end),
    address=coalesce(nullif(btrim(b.address),''),nullif(btrim(concat_ws(' ',nullif(v_profile->>'base_address',''),nullif(v_profile->>'address_detail',''))),''),nullif(v_customer.address,'')),
    phone=coalesce(nullif(btrim(b.phone),''),v_phone), store_phone=coalesce(nullif(btrim(b.store_phone),''),v_store_phone), updated_at=clock_timestamp()
  where b.company_id=p_company and b.id=p_lead;
  if v_type='store_signup_review' then
    perform public.finalize_store_signup_v1(p_company,v_store_account,'company_link',p_lead);
    update public.lead_actions la set voided_at=clock_timestamp(),voided_by=left(coalesce(p_actor_name,'관리자'),80),void_reason='연결 확인 완료'
      where la.company_id=p_company and la.action_type=v_type and la.voided_at is null and la.lead_id=any(v_candidate_ids);
  else
    update public.lead_actions la set voided_at=clock_timestamp(),voided_by=left(coalesce(p_actor_name,'관리자'),80),void_reason='연결 확인 완료'
      where la.company_id=p_company and la.action_type=v_type and la.voided_at is null and la.memo=v_memo and la.created_at=v_created_at;
    insert into public.lead_actions(company_id,lead_id,action_type,result,memo,actor_name)
      values(p_company,p_lead,'customer_link','기존 거래처 연결','관리자 후보 확인',left(coalesce(p_actor_name,'관리자'),80));
  end if;
  insert into public.admin_audit_logs(actor_user_id,company_id,action,target_type,target_id,metadata)
    values(p_actor_user,p_company,'lead_link_review_resolved','lead',p_lead,
      jsonb_build_object('customerId',p_customer,'reviewType',v_type,'candidateIds',to_jsonb(v_candidate_ids)));
  return query select p_lead,p_customer,v_type;
end $$;

revoke all on function public.list_lead_link_reviews_v1(uuid), public.resolve_lead_link_review_v1(uuid,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.list_lead_link_reviews_v1(uuid), public.resolve_lead_link_review_v1(uuid,uuid,uuid,uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
