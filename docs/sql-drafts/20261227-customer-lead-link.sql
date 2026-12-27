-- 12/27 CC-F8 기존 거래처 ↔ 리드 연결. 대표 "기거래 매장은 이미 정보가 있으니 지도표에서 상세 리드와 연결".
-- 운영 확인(12/27 17:0x, 대표 회사): 거래처 22곳 중 리드 연결 1곳. 18곳은 30m 안에 리드가 없어(인허가 리드 범위 밖) 연결할 리드 자체가 없다.
-- 규칙(CX-F3c finalize_store_signup_v2와 같은 찾기 순서·같은 정규화 함수): 사업자번호 → 상호 정규화 + (도로명·번지 또는 전화 끝 8자리) → 상호 정규화 + 30m.
--   1곳: 연결(matched_customer_*) + 상태 "기존 거래처" + 리드 빈 칸만 채움. 0곳: 거래처 정보로 리드를 새로 만듦(source existing_customer).
--   2곳 이상: 연결하지 않고 후보마다 "거래처 연결 확인 필요"를 남김(담당자가 고름).
-- "기존 거래처" 상태·matched_customer_id가 있으면 가는 길(salesEligibleLeadFilter)의 영업 대상에서 빠진다.
-- 의존: 20261227-cx-f3c-store-signup-lead.sql(signup_lead_text_v2·signup_lead_road_v2)을 먼저 적용.
-- Draft only; do not run without DB approval.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$ begin
  if to_regprocedure('public.signup_lead_text_v2(text)') is null or to_regprocedure('public.signup_lead_road_v2(text)') is null then
    raise exception 'customer_lead_link_requires_cx_f3c';
  end if;
end $$;

alter table public.business_permit_leads drop constraint if exists business_permit_leads_match_method_check;
alter table public.business_permit_leads add constraint business_permit_leads_match_method_check check (
  matched_customer_method is null or matched_customer_method = any (array['business_number','name_address','manual','conversion','store_signup','customer_link']));

-- 되돌리기용: 이 초안이 만들거나 바꾼 리드와 바꾸기 전 값.
create table if not exists public.customer_lead_link_log_20261227 (
  lead_id uuid primary key,
  company_id uuid not null,
  customer_id uuid not null,
  created_lead boolean not null,
  previous jsonb not null default '{}',
  linked_at timestamptz not null default clock_timestamp()
);
alter table public.customer_lead_link_log_20261227 enable row level security;
revoke all on public.customer_lead_link_log_20261227 from public, anon, authenticated;
grant select, insert, delete on public.customer_lead_link_log_20261227 to service_role;

create or replace function public.link_customer_lead_v1(p_company uuid, p_customer uuid)
returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  c public.normalized_customers%rowtype; l public.business_permit_leads%rowtype; ids uuid[] := '{}'; method text;
  name_key text; business text; v_phone text; mobile text; lat numeric; lng numeric; store_phone_value text;
begin
  perform pg_advisory_xact_lock(hashtextextended('customer-lead-v1:' || p_company::text, 0));
  select * into c from public.normalized_customers where company_id = p_company and id = p_customer and duplicate_of is null;
  if not found then return jsonb_build_object('match', 'missing'); end if;
  if exists (select 1 from public.business_permit_leads where company_id = p_company and matched_customer_id = p_customer and merged_into_lead_id is null) then
    return jsonb_build_object('match', 'already');
  end if;
  name_key := public.signup_lead_text_v2(coalesce(nullif(c.business_name, ''), c.customer_name));
  if name_key = '' then return jsonb_build_object('match', 'no_name'); end if;
  business := regexp_replace(coalesce(c.business_registration_number, ''), '\D', '', 'g');
  if business !~ '^\d{10}$' or business ~ '^(\d)\1{9}$' then business := null; end if;
  v_phone := nullif(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), '');
  mobile := regexp_replace(coalesce(c.owner_mobile, ''), '\D', '', 'g');
  if mobile !~ '^010[0-9]{8}$' then mobile := null; end if;
  store_phone_value := case when v_phone ~ '^(02[0-9]{7,8}|070[0-9]{8}|0(3[1-3]|4[1-4]|5[1-5]|6[1-4])[0-9]{7,8})$' then v_phone end;
  lat := c.latitude; lng := c.longitude;
  if lat is null or lng is null or lat not between 33 and 39 or lng not between 124 and 132 then lat := null; lng := null; end if;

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
      select p_company, id, 'customer_link_review', '거래처 연결 확인 필요', '거래처 연결 확인 필요 · 거래처: ' || coalesce(c.customer_name, '') || ' · 후보: ' || array_to_string(ids, ', '), '시스템' from unnest(ids) id;
    return jsonb_build_object('match', 'ambiguous', 'candidateIds', to_jsonb(ids));
  end if;

  if cardinality(ids) = 0 then
    insert into public.business_permit_leads(company_id, business_name, business_number, representative_name, address, phone, owner_mobile_phone, store_phone,
        latitude, longitude, source, status, lead_period, matched_customer_id, matched_customer_at, matched_customer_method, matched_customer_confidence)
      values (p_company, coalesce(nullif(c.business_name, ''), c.customer_name),
        case when business is not null and not exists (select 1 from public.business_permit_leads x where x.company_id = p_company and x.business_number = business) then business end,
        nullif(c.representative_name, ''), nullif(c.address, ''), v_phone, mobile, store_phone_value, lat, lng,
        'existing_customer', '기존 거래처', 'old', p_customer, clock_timestamp(), 'customer_link', 100)
      returning * into l;
    insert into public.customer_lead_link_log_20261227(lead_id, company_id, customer_id, created_lead) values (l.id, p_company, p_customer, true);
  else
    select * into l from public.business_permit_leads where company_id = p_company and id = ids[1] for update;
    if l.matched_customer_id is not null and l.matched_customer_id <> p_customer then
      insert into public.lead_actions(company_id, lead_id, action_type, result, memo, actor_name)
        values (p_company, l.id, 'customer_link_review', '거래처 연결 확인 필요', '거래처 연결 확인 필요 · 이미 다른 거래처에 연결됨 · 거래처: ' || coalesce(c.customer_name, ''), '시스템');
      return jsonb_build_object('match', 'conflict', 'leadId', l.id);
    end if;
    insert into public.customer_lead_link_log_20261227(lead_id, company_id, customer_id, created_lead, previous)
      values (l.id, p_company, p_customer, false, jsonb_build_object('status', l.status, 'representative_name', l.representative_name, 'owner_mobile_phone', l.owner_mobile_phone,
        'business_number', l.business_number, 'phone', l.phone, 'store_phone', l.store_phone, 'matched_customer_id', l.matched_customer_id,
        'matched_customer_at', l.matched_customer_at, 'matched_customer_method', l.matched_customer_method, 'matched_customer_confidence', l.matched_customer_confidence))
      on conflict (lead_id) do nothing;
    update public.business_permit_leads set
      matched_customer_id = p_customer, matched_customer_at = clock_timestamp(), matched_customer_method = method,
      matched_customer_confidence = case when method = 'business_number' then 100 else 90 end,
      status = '기존 거래처',
      representative_name = coalesce(nullif(btrim(representative_name), ''), nullif(c.representative_name, '')),
      owner_mobile_phone = coalesce(owner_mobile_phone, mobile),
      business_number = coalesce(nullif(btrim(business_number), ''),
        case when business is not null and not exists (select 1 from public.business_permit_leads x where x.company_id = p_company and x.id <> l.id and x.business_number = business) then business end),
      phone = coalesce(nullif(btrim(phone), ''), v_phone),
      store_phone = coalesce(store_phone, store_phone_value),
      updated_at = clock_timestamp()
     where company_id = p_company and id = l.id;
  end if;
  insert into public.lead_actions(company_id, lead_id, action_type, result, memo, actor_name)
    values (p_company, l.id, 'customer_link', '기존 거래처 연결', '기존 거래처 연결 · ' || coalesce(c.customer_name, ''), '시스템');
  return jsonb_build_object('match', case when cardinality(ids) = 0 then 'created' else 'linked' end, 'leadId', l.id, 'method', method);
end $$;
revoke all on function public.link_customer_lead_v1(uuid, uuid) from public, anon, authenticated;
grant execute on function public.link_customer_lead_v1(uuid, uuid) to service_role;

-- 한 번 채우기: 승인된 회사만(:'company_id' psql 변수). 비우면 어떤 회사도 건드리지 않는다.
create temporary table customer_lead_link_result on commit drop as
select n.id customer_id, public.link_customer_lead_v1(n.company_id, n.id) result
  from public.normalized_customers n
 where n.company_id::text = nullif(current_setting('maju.customer_lead_company', true), '')
   and n.duplicate_of is null
 order by n.created_at, n.id;

insert into public.admin_audit_logs(action, target_type, company_id, metadata)
select 'db_migration_applied', 'sql_draft', nullif(current_setting('maju.customer_lead_company', true), '')::uuid,
       jsonb_build_object('file', 'docs/sql-drafts/20261227-customer-lead-link.sql',
         'linked', (select count(*) from customer_lead_link_result where result->>'match' = 'linked'),
         'created', (select count(*) from customer_lead_link_result where result->>'match' = 'created'),
         'ambiguous', (select count(*) from customer_lead_link_result where result->>'match' in ('ambiguous', 'conflict')),
         'already', (select count(*) from customer_lead_link_result where result->>'match' = 'already'));

commit;
