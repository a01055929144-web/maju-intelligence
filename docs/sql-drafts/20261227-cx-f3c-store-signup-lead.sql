-- DRAFT ONLY CX-F3c. No operating apply/activation. Requires CX-142 and lead-contact-phones.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
create table if not exists public.store_signup_lead_finalizations (
  company_id uuid not null,
  store_account_id uuid not null,
  result jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key(company_id, store_account_id),
  foreign key(company_id,store_account_id) references public.store_accounts(company_id,id) on delete restrict
);
alter table public.store_signup_lead_finalizations enable row level security;
revoke all on public.store_signup_lead_finalizations from public, anon, authenticated;
grant select, insert on public.store_signup_lead_finalizations to service_role;

create function public.signup_lead_text_v2(p_value text) returns text
language sql immutable parallel safe set search_path = public, pg_temp as $$
 select regexp_replace(regexp_replace(lower(normalize(coalesce(p_value,''), NFKC)), '\([^)]*\)', '', 'g'), '[^0-9a-z가-힣]', '', 'g')
$$;
create function public.signup_lead_road_v2(p_value text) returns text
language sql immutable parallel safe set search_path = public, pg_temp as $$
 select coalesce(m[1] || ':' || m[2], '') from (select regexp_match(regexp_replace(normalize(coalesce(p_value,''), NFKC), '\([^)]*\)', ' ', 'g'), '([가-힣0-9·.]+(?:대로|로|길))\s*(\d+(?:-\d+)?)(?!\d)') m) s
$$;
create function public.finalize_store_signup_v2(p_company uuid, p_store_account uuid, p_route text, p_invite_token_hash text default null)
returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
 a public.store_accounts%rowtype; c jsonb; profile jsonb; owner_info jsonb;
 l public.business_permit_leads%rowtype; linked uuid; ids uuid[] := '{}'; match_method text;
 name_key text; business text; address_text text; v_phone text; mobile text; representative text;
 lat numeric; lng numeric; result jsonb; previous jsonb; incoming jsonb; conflicts jsonb := '{}'; k text; v text;
begin
 if p_route is null or p_route not in ('invite','company_link') then raise exception 'store_signup_invalid_route'; end if;
 if p_invite_token_hash is not null and p_invite_token_hash !~ '^[0-9a-f]{64}$' then raise exception 'store_signup_invalid_token_hash'; end if;
 -- ponytail: serialize signup finalizers per company; split by identity only if measured throughput requires it.
 perform pg_advisory_xact_lock(hashtextextended('signup-lead-v2:' || p_company::text,0));
 select * into a from public.store_accounts where company_id=p_company and id=p_store_account and status='active' for update;
 if not found then raise exception 'store_account_not_found'; end if;
 select f.result into result from public.store_signup_lead_finalizations f where company_id=p_company and store_account_id=p_store_account;
 if found then return result || jsonb_build_object('replayed',true); end if;
 select to_jsonb(n) into c from public.normalized_customers n where company_id=p_company and id=a.customer_id for share;
 if not found then raise exception 'store_signup_customer_not_found'; end if;
 select to_jsonb(u) into owner_info from public.store_account_members m join public.app_users u on u.id=m.auth_user_id
  where m.company_id=p_company and m.store_account_id=p_store_account and m.status='active' and m.role='owner'
  and u.kakao_user_id is not null;
 if not found then raise exception 'store_signup_kakao_owner_required'; end if;
 select to_jsonb(p) into profile from public.store_profiles p where p.id=(to_jsonb(a)->>'store_profile_id')::uuid and p.status='active' for share;
 name_key := public.signup_lead_text_v2(coalesce(nullif(profile->>'store_name',''),c->>'customer_name'));
 if name_key='' then raise exception 'store_signup_business_name_required'; end if;
 business := regexp_replace(coalesce(nullif(profile->>'business_registration_number',''),nullif(to_jsonb(a)->>'business_registration_number',''),c->>'business_registration_number',''),'\D','','g');
 if business !~ '^\d{10}$' or business ~ '^(\d)\1{9}$' then business:=null; end if;
 address_text := nullif(btrim(concat_ws(' ',coalesce(nullif(profile->>'base_address',''),c->>'address'),nullif(profile->>'address_detail',''))),'');
 v_phone := nullif(regexp_replace(coalesce(c->>'phone',''),'\D','','g'),'');
 mobile := regexp_replace(coalesce(owner_info->>'phone',''),'\D','','g');
 if mobile !~ '^010[0-9]{8}$' then mobile:=null; end if;
 representative := coalesce(nullif(profile->>'representative_name',''),nullif(c->>'representative_name',''),nullif(owner_info->>'name',''));
 lat := nullif(c->>'latitude','')::numeric; lng := nullif(c->>'longitude','')::numeric;
 if lat is null or lng is null or lat not between -90 and 90 or lng not between -180 and 180 then lat:=null; lng:=null; end if;
 -- A linked lead must come from this account's actual consumed activation, never a client-supplied lead id.
 if p_invite_token_hash is not null then
  select s.lead_id into linked from public.store_owner_activation_requests r join public.pricing_document_share_links s
   on s.company_id=r.company_id and s.id=r.share_link_id
   where r.company_id=p_company and r.store_account_id=p_store_account and r.customer_id=a.customer_id
    and r.invite_token_hash=p_invite_token_hash and r.consumed_at is not null and r.cancelled_at is null;
 end if;
 select coalesce(array_agg(id order by id),'{}') into ids from public.business_permit_leads
  where company_id=p_company and merged_into_lead_id is null and id=linked;
 match_method:='linked_lead';
 if cardinality(ids)=0 then
  select coalesce(array_agg(id order by id),'{}') into ids from public.business_permit_leads where company_id=p_company and merged_into_lead_id is null
   and business is not null and regexp_replace(coalesce(business_number,''),'\D','','g')=business;
  match_method:='business_number';
 end if;
 if cardinality(ids)=0 then
  select coalesce(array_agg(id order by id),'{}') into ids from public.business_permit_leads where company_id=p_company and merged_into_lead_id is null
   and public.signup_lead_text_v2(business_name)=name_key and (
    (public.signup_lead_road_v2(address_text)<>'' and public.signup_lead_road_v2(address)=public.signup_lead_road_v2(address_text))
    or exists(select 1 from unnest(array[business_permit_leads.phone,store_phone,owner_mobile_phone]) existing_phone,
      unnest(array[v_phone,mobile]) signup_phone
      where length(regexp_replace(coalesce(signup_phone,''),'\D','','g'))>=8
       and right(regexp_replace(coalesce(existing_phone,''),'\D','','g'),8)=right(regexp_replace(signup_phone,'\D','','g'),8))));
  match_method:='name_address_or_phone';
 end if;
 if cardinality(ids)=0 then
  select coalesce(array_agg(id order by id),'{}') into ids from public.business_permit_leads where company_id=p_company and merged_into_lead_id is null
   and public.signup_lead_text_v2(business_name)=name_key and lat is not null and lng is not null
   and latitude between -90 and 90 and longitude between -180 and 180
   and 2*6371000*asin(sqrt(least(1,power(sin(radians(latitude-lat)/2),2)+cos(radians(lat))*cos(radians(latitude))*power(sin(radians(longitude-lng)/2),2))))<=30;
  match_method:='name_nearby';
 end if;
 if cardinality(ids)>1 then
  insert into public.lead_actions(company_id,lead_id,action_type,result,memo,actor_name)
   select p_company,id,'store_signup_review','가입 매장 연결 확인 필요','가입 매장 연결 확인 필요 · 후보: '||array_to_string(ids,', '),'시스템' from unnest(ids) id;
  result:=public.finalize_store_signup_v1(p_company,p_store_account,p_route,null)||jsonb_build_object('match','ambiguous','candidateIds',to_jsonb(ids),'method',match_method);
 else
  if cardinality(ids)=0 then
   insert into public.business_permit_leads(company_id,business_name,business_number,representative_name,address,phone,owner_mobile_phone,store_phone,latitude,longitude,source,status)
    values(p_company,coalesce(nullif(profile->>'store_name',''),c->>'customer_name'),business,representative,address_text,v_phone,mobile,
     case when v_phone ~ '^(02[0-9]{7,8}|070[0-9]{8}|0(3[1-3]|4[1-4]|5[1-5]|6[1-4])[0-9]{7,8})$' then v_phone end,lat,lng,'store_signup','가입함') returning * into l;
   match_method:='created';
  else
   select * into l from public.business_permit_leads where company_id=p_company and id=ids[1] and merged_into_lead_id is null for update;
   if not found then raise exception 'store_signup_lead_changed'; end if;
  end if;
  if l.matched_customer_id is not null and l.matched_customer_id<>a.customer_id then
   insert into public.lead_actions(company_id,lead_id,action_type,result,memo,actor_name)
    values(p_company,l.id,'store_signup_review','가입 매장 연결 확인 필요','가입 매장 연결 확인 필요 · 기존 다른 거래처 연결','시스템');
   result:=public.finalize_store_signup_v1(p_company,p_store_account,p_route,null)||jsonb_build_object('match','conflict','candidateIds',jsonb_build_array(l.id),'method',match_method);
  else
   previous:=to_jsonb(l);
   incoming:=jsonb_strip_nulls(jsonb_build_object('representative_name',representative,'owner_mobile_phone',mobile,'business_number',business,'address',address_text,'phone',v_phone,
    'store_phone',case when v_phone ~ '^(02[0-9]{7,8}|070[0-9]{8}|0(3[1-3]|4[1-4]|5[1-5]|6[1-4])[0-9]{7,8})$' then v_phone end));
   -- A linked lead can differ from the number candidate. Never violate or weaken the existing business-number uniqueness.
   if business is not null and exists(select 1 from public.business_permit_leads b where b.company_id=p_company and b.id<>l.id and regexp_replace(coalesce(b.business_number,''),'\D','','g')=business) then
    conflicts:=conflicts||jsonb_build_object('business_number',business); incoming:=incoming-'business_number';
   end if;
   for k,v in select key,value from jsonb_each_text(incoming) loop
    if nullif(btrim(previous->>k),'') is not null and previous->>k<>v then conflicts:=conflicts||jsonb_build_object(k,v); end if;
   end loop;
   update public.business_permit_leads set
    representative_name=coalesce(nullif(btrim(representative_name),''),incoming->>'representative_name'),
    owner_mobile_phone=coalesce(nullif(btrim(owner_mobile_phone),''),incoming->>'owner_mobile_phone'),
    business_number=coalesce(nullif(btrim(business_number),''),incoming->>'business_number'),
    address=coalesce(nullif(btrim(address),''),incoming->>'address'), phone=coalesce(nullif(btrim(business_permit_leads.phone),''),incoming->>'phone'),
    store_phone=coalesce(nullif(btrim(store_phone),''),incoming->>'store_phone'),updated_at=clock_timestamp()
    where company_id=p_company and id=l.id;
   if conflicts<>'{}' then
    insert into public.lead_actions(company_id,lead_id,action_type,result,memo,actor_name)
     values(p_company,l.id,'store_signup_info','가입 정보 확인','가입 정보: '||conflicts::text,'시스템');
   end if;
   result:=public.finalize_store_signup_v1(p_company,p_store_account,p_route,l.id)||jsonb_build_object('match','matched','leadId',l.id,'method',match_method);
  end if;
 end if;
 result:=result||jsonb_build_object('replayed',false);
 insert into public.store_signup_lead_finalizations(company_id,store_account_id,result) values(p_company,p_store_account,result);
 return result;
end $$;
revoke all on function public.signup_lead_text_v2(text), public.signup_lead_road_v2(text), public.finalize_store_signup_v2(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.signup_lead_text_v2(text), public.signup_lead_road_v2(text), public.finalize_store_signup_v2(uuid,uuid,text,text) to service_role;
notify pgrst,'reload schema';
commit;
