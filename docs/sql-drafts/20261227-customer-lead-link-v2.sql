-- 12/27 CC-F8b 기존 거래처 → 리드: "거래처 값 우선". 대표 18:20 "지도·리드 검색에서 DB에 없는 상호를 등록해 거래처 전환하면
--   그 값 그대로 리드 정보처럼 — 고객사의 정보가 다 맞다고 봐야".
-- v1(20261227-customer-lead-link.sql)과 같은 찾기 순서·정규화(signup_lead_text_v2/road_v2). 다른 점:
--   ① 맞는 리드가 있으면 거래처에 값이 있는 칸은 **거래처 값으로 덮는다**(상호·주소·전화·매장 전화·점주·점주 휴대폰·사업자번호·좌표·카카오/네이버 링크·업종).
--      사업자번호가 다른 리드와 겹치면 그 칸만 덮지 않고 "거래처 연결 확인 필요"로 남긴다(같은 매장 두 줄 방지).
--   ② 이미 연결된 거래처도 다시 부르면 같은 규칙으로 맞춘다(거래처 수정 뒤 호출 → 리드 동기화).
--   ③ 새 리드에 카카오/네이버 링크·업종도 옮긴다.
--   ④ 바꾸기 전 값은 customer_lead_sync_log에 줄마다 남기고(down·되돌리기), 타임라인에는 바뀐 칸 이름만.
-- 카카오 가입 매장(finalize_store_signup_v2)은 그대로 빈 칸만 채운다(점주 입력값은 담당자가 [리드에 반영]으로 고름).
-- 의존: 20261227-cx-f3c-store-signup-lead.sql, 20261227-customer-lead-link.sql(허용값 customer_link). Draft only; do not run without DB approval.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$ begin
  if to_regprocedure('public.signup_lead_text_v2(text)') is null or to_regprocedure('public.link_customer_lead_v1(uuid,uuid)') is null then
    raise exception 'customer_lead_link_v2_requires_v1_and_cx_f3c';
  end if;
end $$;

create table if not exists public.customer_lead_sync_log (
  id bigint generated always as identity primary key,
  company_id uuid not null,
  lead_id uuid not null,
  customer_id uuid not null,
  created_lead boolean not null default false,
  previous jsonb not null default '{}',
  changed text[] not null default '{}',
  synced_at timestamptz not null default clock_timestamp()
);
create index if not exists customer_lead_sync_log_lead_idx on public.customer_lead_sync_log(company_id, lead_id, id desc);
alter table public.customer_lead_sync_log enable row level security;
revoke all on public.customer_lead_sync_log from public, anon, authenticated;
grant select, insert, delete on public.customer_lead_sync_log to service_role;

create or replace function public.link_customer_lead_v2(p_company uuid, p_customer uuid)
returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  c public.normalized_customers%rowtype; l public.business_permit_leads%rowtype; ids uuid[] := '{}'; method text := 'already';
  name_value text; name_key text; business text; v_phone text; mobile text; lat numeric; lng numeric; store_phone_value text;
  incoming jsonb; previous jsonb; changed text[] := '{}'; k text; bizno_conflict boolean := false;
begin
  perform pg_advisory_xact_lock(hashtextextended('customer-lead-v1:' || p_company::text, 0));
  select * into c from public.normalized_customers where company_id = p_company and id = p_customer and duplicate_of is null;
  if not found then return jsonb_build_object('match', 'missing'); end if;
  name_value := nullif(btrim(coalesce(nullif(c.business_name, ''), c.customer_name)), '');
  name_key := public.signup_lead_text_v2(name_value);
  if name_key = '' then return jsonb_build_object('match', 'no_name'); end if;
  business := regexp_replace(coalesce(c.business_registration_number, ''), '\D', '', 'g');
  if business !~ '^\d{10}$' or business ~ '^(\d)\1{9}$' then business := null; end if;
  v_phone := nullif(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), '');
  mobile := regexp_replace(coalesce(c.owner_mobile, ''), '\D', '', 'g');
  if mobile !~ '^010[0-9]{8}$' then mobile := null; end if;
  store_phone_value := case when v_phone ~ '^(02[0-9]{7,8}|070[0-9]{8}|0(3[1-3]|4[1-4]|5[1-5]|6[1-4])[0-9]{7,8})$' then v_phone end;
  lat := c.latitude; lng := c.longitude;
  if lat is null or lng is null or lat not between 33 and 39 or lng not between 124 and 132 then lat := null; lng := null; end if;

  select * into l from public.business_permit_leads where company_id = p_company and matched_customer_id = p_customer and merged_into_lead_id is null order by created_at, id limit 1 for update;
  if not found then
    if business is not null then
      select coalesce(array_agg(id order by id), '{}') into ids from public.business_permit_leads
       where company_id = p_company and merged_into_lead_id is null and regexp_replace(coalesce(business_number, ''), '\D', '', 'g') = business;
      method := 'business_number';
    end if;
    if cardinality(ids) = 0 then
      select coalesce(array_agg(id order by id), '{}') into ids from public.business_permit_leads b
       where b.company_id = p_company and b.merged_into_lead_id is null and public.signup_lead_text_v2(b.business_name) = name_key and (
         (public.signup_lead_road_v2(c.address) <> '' and public.signup_lead_road_v2(b.address) = public.signup_lead_road_v2(c.address))
         or exists (select 1 from unnest(array[b.phone, b.store_phone, b.owner_mobile_phone]) existing_phone, unnest(array[v_phone, mobile]) customer_phone
                     where length(coalesce(customer_phone, '')) >= 8 and right(regexp_replace(coalesce(existing_phone, ''), '\D', '', 'g'), 8) = right(customer_phone, 8)));
      method := 'name_address';
    end if;
    if cardinality(ids) = 0 and lat is not null then
      select coalesce(array_agg(id order by id), '{}') into ids from public.business_permit_leads b
       where b.company_id = p_company and b.merged_into_lead_id is null and public.signup_lead_text_v2(b.business_name) = name_key
         and b.latitude between 33 and 39 and b.longitude between 124 and 132
         and 2 * 6371000 * asin(sqrt(least(1, power(sin(radians(b.latitude - lat) / 2), 2) + cos(radians(lat)) * cos(radians(b.latitude)) * power(sin(radians(b.longitude - lng) / 2), 2)))) <= 30;
      method := 'name_address';
    end if;
    if cardinality(ids) > 1 then
      insert into public.lead_actions(company_id, lead_id, action_type, result, memo, actor_name)
        select p_company, id, 'customer_link_review', '거래처 연결 확인 필요', '거래처 연결 확인 필요 · 거래처: ' || name_value || ' · 후보: ' || array_to_string(ids, ', '), '시스템' from unnest(ids) id;
      return jsonb_build_object('match', 'ambiguous', 'candidateIds', to_jsonb(ids));
    end if;
    if cardinality(ids) = 0 then
      insert into public.business_permit_leads(company_id, business_name, business_number, representative_name, address, phone, owner_mobile_phone, store_phone,
          latitude, longitude, kakao_place_url, naver_place_url, industry_raw, source, status, lead_period,
          matched_customer_id, matched_customer_at, matched_customer_method, matched_customer_confidence)
        values (p_company, name_value,
          case when business is not null and not exists (select 1 from public.business_permit_leads x where x.company_id = p_company and x.business_number = business) then business end,
          nullif(c.representative_name, ''), nullif(c.address, ''), v_phone, mobile, store_phone_value, lat, lng,
          nullif(c.kakao_place_url, ''), nullif(c.naver_place_url, ''), nullif(c.industry, ''),
          'existing_customer', '기존 거래처', 'old', p_customer, clock_timestamp(), 'customer_link', 100)
        returning * into l;
      insert into public.customer_lead_sync_log(company_id, lead_id, customer_id, created_lead) values (p_company, l.id, p_customer, true);
      insert into public.lead_actions(company_id, lead_id, action_type, result, memo, actor_name)
        values (p_company, l.id, 'customer_link', '기존 거래처 연결', '거래처 정보로 리드 만듦 · ' || name_value, '시스템');
      return jsonb_build_object('match', 'created', 'leadId', l.id);
    end if;
    select * into l from public.business_permit_leads where company_id = p_company and id = ids[1] for update;
    if l.matched_customer_id is not null and l.matched_customer_id <> p_customer then
      insert into public.lead_actions(company_id, lead_id, action_type, result, memo, actor_name)
        values (p_company, l.id, 'customer_link_review', '거래처 연결 확인 필요', '거래처 연결 확인 필요 · 이미 다른 거래처에 연결됨 · 거래처: ' || name_value, '시스템');
      return jsonb_build_object('match', 'conflict', 'leadId', l.id);
    end if;
  end if;

  -- 거래처 값 우선: 거래처에 값이 있고 리드와 다른 칸만.
  incoming := jsonb_strip_nulls(jsonb_build_object('business_name', name_value, 'business_number', business, 'representative_name', nullif(btrim(c.representative_name), ''),
    'address', nullif(btrim(c.address), ''), 'phone', v_phone, 'owner_mobile_phone', mobile, 'store_phone', store_phone_value,
    'latitude', lat, 'longitude', lng, 'kakao_place_url', nullif(btrim(c.kakao_place_url), ''), 'naver_place_url', nullif(btrim(c.naver_place_url), ''),
    'industry_raw', nullif(btrim(c.industry), '')));
  if incoming ? 'business_number' and exists (select 1 from public.business_permit_leads x where x.company_id = p_company and x.id <> l.id and x.business_number = business) then
    incoming := incoming - 'business_number'; bizno_conflict := true;
  end if;
  previous := to_jsonb(l);
  for k in select key from jsonb_each(incoming) loop
    if (previous->k) is distinct from (incoming->k) and coalesce(previous->>k, '') is distinct from (incoming->>k) then changed := array_append(changed, k); end if;
  end loop;
  if l.matched_customer_id is distinct from p_customer or l.status is distinct from '기존 거래처' then changed := array_append(changed, 'link'::text); end if;

  if cardinality(changed) > 0 then
    insert into public.customer_lead_sync_log(company_id, lead_id, customer_id, previous, changed)
      values (p_company, l.id, p_customer, jsonb_build_object('business_name', l.business_name, 'business_number', l.business_number, 'representative_name', l.representative_name,
        'address', l.address, 'phone', l.phone, 'owner_mobile_phone', l.owner_mobile_phone, 'store_phone', l.store_phone, 'latitude', l.latitude, 'longitude', l.longitude,
        'kakao_place_url', l.kakao_place_url, 'naver_place_url', l.naver_place_url, 'industry_raw', l.industry_raw, 'status', l.status,
        'matched_customer_id', l.matched_customer_id, 'matched_customer_at', l.matched_customer_at, 'matched_customer_method', l.matched_customer_method,
        'matched_customer_confidence', l.matched_customer_confidence), changed);
    update public.business_permit_leads set
      business_name = coalesce(incoming->>'business_name', business_name),
      business_number = coalesce(incoming->>'business_number', business_number),
      representative_name = coalesce(incoming->>'representative_name', representative_name),
      address = coalesce(incoming->>'address', address),
      phone = coalesce(incoming->>'phone', phone),
      owner_mobile_phone = coalesce(incoming->>'owner_mobile_phone', owner_mobile_phone),
      store_phone = coalesce(incoming->>'store_phone', store_phone),
      latitude = coalesce((incoming->>'latitude')::numeric, latitude),
      longitude = coalesce((incoming->>'longitude')::numeric, longitude),
      kakao_place_url = coalesce(incoming->>'kakao_place_url', kakao_place_url),
      naver_place_url = coalesce(incoming->>'naver_place_url', naver_place_url),
      industry_raw = coalesce(incoming->>'industry_raw', industry_raw),
      status = '기존 거래처',
      matched_customer_id = p_customer,
      matched_customer_at = coalesce(case when matched_customer_id = p_customer then matched_customer_at end, clock_timestamp()),
      matched_customer_method = case when matched_customer_id = p_customer then matched_customer_method else method end,
      matched_customer_confidence = case when matched_customer_id = p_customer then matched_customer_confidence when method = 'business_number' then 100 else 90 end,
      updated_at = clock_timestamp()
     where company_id = p_company and id = l.id;
    insert into public.lead_actions(company_id, lead_id, action_type, result, memo, actor_name)
      values (p_company, l.id, 'customer_sync', '거래처 정보로 바꿈', '거래처 정보로 바꿈: ' || array_to_string(array_remove(changed, 'link'), ', ') || case when 'link' = any(changed) then ' · 기존 거래처 연결' else '' end, '시스템');
  end if;
  if bizno_conflict and not exists (select 1 from public.lead_actions a where a.company_id = p_company and a.lead_id = l.id
      and a.action_type = 'customer_link_review' and a.memo = '거래처 사업자번호가 다른 리드에 이미 있음 · 거래처: ' || name_value) then
    insert into public.lead_actions(company_id, lead_id, action_type, result, memo, actor_name)
      values (p_company, l.id, 'customer_link_review', '거래처 연결 확인 필요', '거래처 사업자번호가 다른 리드에 이미 있음 · 거래처: ' || name_value, '시스템');
  end if;
  return jsonb_build_object('match', case when method = 'already' then 'synced' else 'linked' end, 'leadId', l.id, 'changed', to_jsonb(changed));
end $$;
revoke all on function public.link_customer_lead_v2(uuid, uuid) from public, anon, authenticated;
grant execute on function public.link_customer_lead_v2(uuid, uuid) to service_role;

-- 한 번 맞추기: 승인된 회사만(maju.customer_lead_company). 비면 0건.
create temporary table customer_lead_v2_result on commit drop as
select n.id customer_id, public.link_customer_lead_v2(n.company_id, n.id) result
  from public.normalized_customers n
 where n.company_id::text = nullif(current_setting('maju.customer_lead_company', true), '')
   and n.duplicate_of is null
 order by n.created_at, n.id;

insert into public.admin_audit_logs(action, target_type, company_id, metadata)
select 'db_migration_applied', 'sql_draft', nullif(current_setting('maju.customer_lead_company', true), '')::uuid,
       jsonb_build_object('file', 'docs/sql-drafts/20261227-customer-lead-link-v2.sql',
         'created', (select count(*) from customer_lead_v2_result where result->>'match' = 'created'),
         'linked', (select count(*) from customer_lead_v2_result where result->>'match' = 'linked'),
         'synced_changed', (select count(*) from customer_lead_v2_result where result->>'match' = 'synced' and jsonb_array_length(result->'changed') > 0),
         'synced_same', (select count(*) from customer_lead_v2_result where result->>'match' = 'synced' and jsonb_array_length(result->'changed') = 0),
         'ambiguous', (select count(*) from customer_lead_v2_result where result->>'match' in ('ambiguous', 'conflict')));

commit;
