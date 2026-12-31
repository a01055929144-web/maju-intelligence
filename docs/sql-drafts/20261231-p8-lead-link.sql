-- P-8: customer_link_review only. Store signup remains single-choice.
begin;
create function public.resolve_lead_link_review_batch_v1(
  p_company uuid, p_customer uuid, p_leads uuid[], p_candidates uuid[], p_actor_user uuid, p_actor_name text
) returns table(lead_id uuid, customer_id uuid, review_type text)
language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  business text;
  expected uuid[];
  actual uuid[];
  actor text := left(coalesce(p_actor_name,'관리자'),80);
begin
  if coalesce(cardinality(p_candidates),0) not between 1 and 200
    or coalesce(cardinality(p_leads),0) not between 1 and 200
    or cardinality(p_leads) <> (select count(distinct x) from unnest(p_leads) x)
    or cardinality(p_candidates) <> (select count(distinct x) from unnest(p_candidates) x)
    or not (p_leads <@ p_candidates) then raise exception 'lead_link_review_conflict'; end if;

  perform pg_advisory_xact_lock(hashtextextended('lead-link-review:'||p_company::text,0));
  select regexp_replace(n.business_registration_number,'\D','','g') into business
    from public.normalized_customers n where n.company_id=p_company and n.id=p_customer and n.duplicate_of is null for update;
  if business is null or length(business)<>10 then raise exception 'lead_link_review_not_found'; end if;
  select array_agg(x order by x) into expected from unnest(p_candidates) x;
  perform b.id from public.business_permit_leads b where b.company_id=p_company and b.id=any(expected) order by b.id for update;
  perform a.id from public.lead_actions a where a.company_id=p_company and a.lead_id=any(expected)
    and a.action_type='customer_link_review' and a.voided_at is null order by a.id for update;
  if not exists (
    select 1 from public.list_lead_link_reviews_v1(p_company) r
    where r."customerId"=p_customer and r."reviewType"='customer_link_review' and r."blockedReason" is null
      and array(select (x->>'id')::uuid from jsonb_array_elements(r.candidates) x order by 1)=expected
  ) then raise exception 'lead_link_review_not_found'; end if;
  select array_agg(b.id order by b.id) into actual from public.business_permit_leads b
    join public.lead_actions a on a.company_id=b.company_id and a.lead_id=b.id
    where b.company_id=p_company and b.id=any(expected) and b.merged_into_lead_id is null
      and b.matched_customer_id is null and regexp_replace(b.business_number,'\D','','g')=business
      and a.action_type='customer_link_review' and a.voided_at is null;
  if actual is null or not p_leads <@ actual then raise exception 'lead_link_review_conflict'; end if;
  update public.business_permit_leads b set matched_customer_id=p_customer,matched_customer_at=clock_timestamp(),
    matched_customer_method='customer_link',matched_customer_confidence=100,status='기존 거래처'
    where b.company_id=p_company and b.id=any(p_leads);
  update public.lead_actions a set voided_at=clock_timestamp(),voided_by=actor,
    void_reason=case when a.lead_id=any(p_leads) then '연결 확인 완료' else '연결 안 함' end
    where a.company_id=p_company and a.action_type='customer_link_review' and a.voided_at is null and a.lead_id=any(actual);
  insert into public.lead_actions(company_id,lead_id,action_type,result,memo,actor_name)
    select p_company,x,'customer_link','기존 거래처 연결','관리자 후보 확인',actor from unnest(p_leads) x;
  insert into public.admin_audit_logs(actor_user_id,company_id,action,target_type,target_id,metadata)
    select p_actor_user,p_company,'lead_link_review_resolved','lead',x,jsonb_build_object('customerId',p_customer,'candidateIds',expected) from unnest(p_leads) x;
  return query select x,p_customer,'customer_link_review'::text from unnest(p_leads) x;
end $$;
revoke all on function public.resolve_lead_link_review_batch_v1(uuid,uuid,uuid[],uuid[],uuid,text) from public,anon,authenticated;
grant execute on function public.resolve_lead_link_review_batch_v1(uuid,uuid,uuid[],uuid[],uuid,text) to service_role;

create function public.list_lead_link_reviews_v2(p_company uuid)
returns table("reviewType" text,"customerId" uuid,"customerName" text,"storeAccountId" uuid,"blockedReason" text,candidates jsonb,"eligibleLeadIds" uuid[])
language sql security invoker set search_path=public,pg_temp as $$
  select r.*,case when r."reviewType"='customer_link_review' and r."blockedReason" is null then array(
    select distinct b.id from jsonb_array_elements(r.candidates) x
    join public.business_permit_leads b on b.id=(x->>'id')::uuid and b.company_id=p_company
    join public.normalized_customers n on n.company_id=p_company and n.id=r."customerId" and n.duplicate_of is null
    where b.matched_customer_id is null and b.merged_into_lead_id is null
      and regexp_replace(b.business_number,'\D','','g') ~ '^[0-9]{10}$'
      and regexp_replace(b.business_number,'\D','','g')=regexp_replace(n.business_registration_number,'\D','','g')
    order by b.id
  ) end from public.list_lead_link_reviews_v1(p_company) r;
$$;
revoke all on function public.list_lead_link_reviews_v2(uuid) from public,anon,authenticated;
grant execute on function public.list_lead_link_reviews_v2(uuid) to service_role;
commit;
