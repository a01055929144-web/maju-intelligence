\set ON_ERROR_STOP on
-- 12/27 CC-F8b 거래처 값 우선(link_customer_lead_v2) 초안 시험(버리는 PG17 DB). 합성 값만.
do $$ begin if current_setting('server_version_num')::int / 10000 <> 17 then raise exception 'pg17_required'; end if; end $$;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end $$;
create table public.normalized_customers(id uuid primary key, company_id uuid not null, customer_name text, business_name text, business_registration_number text,
  representative_name text, address text, phone text, owner_mobile text, latitude numeric, longitude numeric, kakao_place_url text, naver_place_url text, industry text,
  duplicate_of uuid, created_at timestamptz not null default now());
create table public.business_permit_leads(id uuid primary key default gen_random_uuid(), company_id uuid not null, business_name text not null, business_number text,
  representative_name text, address text, phone text, owner_mobile_phone text check (owner_mobile_phone is null or owner_mobile_phone ~ '^010[0-9]{8}$'), store_phone text,
  latitude numeric, longitude numeric, kakao_place_url text, naver_place_url text, industry_raw text,
  source text not null default 'manual_upload', status text not null default '신규 수집', lead_period text not null default 'recent',
  matched_customer_id uuid references public.normalized_customers(id), matched_customer_at timestamptz, matched_customer_method text, matched_customer_confidence int,
  merged_into_lead_id uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint business_permit_leads_match_method_check check (matched_customer_method is null or matched_customer_method = any (array['business_number','name_address','manual','conversion','store_signup'])));
create unique index business_permit_leads_company_bizno_key on public.business_permit_leads(company_id, business_number) where business_number is not null and business_number <> '';
create table public.lead_actions(id uuid primary key default gen_random_uuid(), company_id uuid not null, lead_id uuid not null references public.business_permit_leads(id), action_type text not null,
  result text, memo text, actor_name text, created_at timestamptz not null default clock_timestamp());
create table public.delivery_route_stops(id uuid primary key default gen_random_uuid(), company_id uuid not null, lead_id uuid);
create table public.admin_audit_logs(id uuid primary key default gen_random_uuid(), actor_user_id uuid, company_id uuid, action text not null, target_type text, target_id uuid, metadata jsonb not null default '{}', created_at timestamptz not null default clock_timestamp());
-- CX-F3c 정규화 함수와 같은 정의(시험 복사).
create function public.signup_lead_text_v2(p_value text) returns text language sql immutable parallel safe set search_path = public, pg_temp as $$
 select regexp_replace(regexp_replace(lower(normalize(coalesce(p_value,''), NFKC)), '\([^)]*\)', '', 'g'), '[^0-9a-z가-힣]', '', 'g') $$;
create function public.signup_lead_road_v2(p_value text) returns text language sql immutable parallel safe set search_path = public, pg_temp as $$
 select coalesce(m[1] || ':' || m[2], '') from (select regexp_match(regexp_replace(normalize(coalesce(p_value,''), NFKC), '\([^)]*\)', ' ', 'g'), '([가-힣0-9·.]+(?:대로|로|길))\s*(\d+(?:-\d+)?)(?!\d)') m) s $$;
-- v1 먼저(회사 설정 없이 → 0건).
\ir ../../docs/sql-drafts/20261227-customer-lead-link.sql

-- c1 지도 등록 상호(리드 없음) → 새 리드에 링크·업종까지. c2 리드와 상호+도로명 일치 → 거래처 값으로 덮음.
-- c3 v1로 이미 연결 → 거래처 수정 뒤 동기화. c4 사업자번호가 다른 리드에 있음 → 그 칸만 안 덮고 확인 필요. 회사 B 불변.
insert into public.normalized_customers(id, company_id, customer_name, business_registration_number, representative_name, address, phone, owner_mobile, latitude, longitude, kakao_place_url, industry) values
 ('c0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','합성 지도식당',null,null,'서울 합성구 지도로 1','0200000001',null,37.5,127.0,'https://place.map.kakao.com/0','한식'),
 ('c0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000001','합성 이번',null,'홍합성','서울 합성구 합성대로 22','0200000002','01000000002',37.51,127.01,null,null),
 ('c0000000-0000-4000-8000-000000000003','a0000000-0000-4000-8000-000000000001','합성삼번',null,null,'서울 합성구 삼번로 3',null,null,37.52,127.02,null,null),
 ('c0000000-0000-4000-8000-000000000004','a0000000-0000-4000-8000-000000000001','합성사번',null,null,'서울 합성구 사번로 4',null,null,null,null,null,null),
 ('c0000000-0000-4000-8000-000000000009','b0000000-0000-4000-8000-000000000002','남의 회사',null,null,null,null,null,null,null,null,null);
insert into public.business_permit_leads(id, company_id, business_name, business_number, representative_name, address, phone, latitude, longitude, status) values
 ('10000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000001','합성이번',null,'김옛날','서울 합성구 합성대로 22 (옛 주소)','0209999999',37.6,127.6,'방문 예정'),
 ('10000000-0000-4000-8000-000000000044','a0000000-0000-4000-8000-000000000001','다른 매장','0000000044',null,null,null,null,null,'신규 수집'),
 ('10000000-0000-4000-8000-000000000045','a0000000-0000-4000-8000-000000000001','합성사번',null,null,'서울 합성구 사번로 4',null,null,null,'신규 수집');
-- c3은 v1로 먼저 연결.
select public.link_customer_lead_v1('a0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000003');
update public.normalized_customers set address = '서울 합성구 새삼번로 33', phone = '0200000003' where id = 'c0000000-0000-4000-8000-000000000003';
-- c4는 사업자번호 없이 v1으로 045에 연결된 뒤, 거래처에 다른 리드(044)의 사업자번호가 들어온 경우.
select public.link_customer_lead_v1('a0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000004');
update public.normalized_customers set business_registration_number = '000-00-00044' where id = 'c0000000-0000-4000-8000-000000000004';

set maju.customer_lead_company = 'a0000000-0000-4000-8000-000000000001';
\ir ../../docs/sql-drafts/20261227-customer-lead-link-v2.sql
\ir ../../docs/sql-drafts/20261227-customer-lead-link-v2.sql
reset maju.customer_lead_company;

do $$ declare r record; begin
  select * into r from public.business_permit_leads where matched_customer_id='c0000000-0000-4000-8000-000000000001';
  if r.business_name <> '합성 지도식당' or r.kakao_place_url <> 'https://place.map.kakao.com/0' or r.industry_raw <> '한식' or r.store_phone <> '0200000001' or r.source <> 'existing_customer' then raise exception 'created %', row_to_json(r); end if;
  select * into r from public.business_permit_leads where id='10000000-0000-4000-8000-000000000002';
  if r.matched_customer_id <> 'c0000000-0000-4000-8000-000000000002' or r.business_name <> '합성 이번' or r.representative_name <> '홍합성' or r.address <> '서울 합성구 합성대로 22'
     or r.phone <> '0200000002' or r.latitude <> 37.51 or r.owner_mobile_phone <> '01000000002' or r.status <> '기존 거래처' then raise exception 'override %', row_to_json(r); end if;
  if (select previous->>'representative_name' from public.customer_lead_sync_log where lead_id='10000000-0000-4000-8000-000000000002' order by id limit 1) <> '김옛날' then raise exception 'previous_logged'; end if;
  select * into r from public.business_permit_leads where matched_customer_id='c0000000-0000-4000-8000-000000000003';
  if r.address <> '서울 합성구 새삼번로 33' or r.phone <> '0200000003' then raise exception 'sync %', row_to_json(r); end if;
  select * into r from public.business_permit_leads where id='10000000-0000-4000-8000-000000000045';
  if r.matched_customer_id <> 'c0000000-0000-4000-8000-000000000004' or r.business_number is not null then raise exception 'bizno_conflict %', row_to_json(r); end if;
  if (select count(*) from public.lead_actions where lead_id='10000000-0000-4000-8000-000000000045' and action_type='customer_link_review') <> 1 then raise exception 'bizno_review_once'; end if;
  if (select business_number from public.business_permit_leads where id='10000000-0000-4000-8000-000000000044') <> '0000000044' then raise exception 'other_lead_touched'; end if;
  -- 두 번째 실행: 바뀐 것 없음 → 동기화 기록·타임라인이 늘지 않는다.
  if (select count(*) from public.lead_actions where action_type='customer_sync' and lead_id='10000000-0000-4000-8000-000000000002') <> 1 then raise exception 'second_run_not_idempotent'; end if;
  if (select (metadata->>'synced_same')::int from public.admin_audit_logs where metadata->>'file' like '%v2.sql' order by created_at desc, id desc limit 1) <> 4 then raise exception 'second_run_counts'; end if;
  if exists(select 1 from public.business_permit_leads where company_id='b0000000-0000-4000-8000-000000000002') then raise exception 'other_company'; end if;
  if has_table_privilege('anon','public.customer_lead_sync_log','select') or has_function_privilege('anon','public.link_customer_lead_v2(uuid,uuid)','execute') then raise exception 'acl'; end if;
end $$;

\ir ../../docs/sql-drafts/20261227-customer-lead-link-v2.down.sql
do $$ declare r record; begin
  select * into r from public.business_permit_leads where id='10000000-0000-4000-8000-000000000002';
  if r.matched_customer_id is not null or r.representative_name <> '김옛날' or r.status <> '방문 예정' or r.latitude <> 37.6 then raise exception 'down_restore %', row_to_json(r); end if;
  if exists(select 1 from public.business_permit_leads where matched_customer_id='c0000000-0000-4000-8000-000000000001') then raise exception 'down_created_left'; end if;
  -- v1로 먼저 연결된 c3은 v1 상태로(연결 유지, 이전 주소).
  select * into r from public.business_permit_leads where matched_customer_id='c0000000-0000-4000-8000-000000000003';
  if r.address <> '서울 합성구 삼번로 3' then raise exception 'down_v1_state %', row_to_json(r); end if;
  if to_regclass('public.customer_lead_sync_log') is not null or to_regprocedure('public.link_customer_lead_v2(uuid,uuid)') is not null then raise exception 'down_left'; end if;
end $$;
select 'customer lead link v2 PG17 ok' as result;
