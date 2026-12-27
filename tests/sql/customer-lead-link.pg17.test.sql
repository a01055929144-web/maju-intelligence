\set ON_ERROR_STOP on
-- 12/27 CC-F8 기존 거래처 ↔ 리드 연결 초안 시험(버리는 PG17 DB). 합성 값만.
do $$ begin if current_setting('server_version_num')::int / 10000 <> 17 then raise exception 'pg17_required'; end if; end $$;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end $$;
create table public.normalized_customers(id uuid primary key, company_id uuid not null, customer_name text, business_name text, business_registration_number text,
  representative_name text, address text, phone text, owner_mobile text, latitude numeric, longitude numeric, duplicate_of uuid, created_at timestamptz not null default now());
create table public.business_permit_leads(id uuid primary key default gen_random_uuid(), company_id uuid not null, business_name text not null, business_number text,
  representative_name text, address text, phone text, owner_mobile_phone text check (owner_mobile_phone is null or owner_mobile_phone ~ '^010[0-9]{8}$'), store_phone text,
  latitude numeric, longitude numeric, source text not null default 'manual_upload', status text not null default '신규 수집', lead_period text not null default 'recent',
  matched_customer_id uuid references public.normalized_customers(id), matched_customer_at timestamptz, matched_customer_method text, matched_customer_confidence int,
  merged_into_lead_id uuid, updated_at timestamptz not null default now(),
  constraint business_permit_leads_match_method_check check (matched_customer_method is null or matched_customer_method = any (array['business_number','name_address','manual','conversion','store_signup'])));
create unique index business_permit_leads_company_bizno_key on public.business_permit_leads(company_id, business_number) where business_number is not null and business_number <> '';
create table public.lead_actions(id uuid primary key default gen_random_uuid(), company_id uuid not null, lead_id uuid not null references public.business_permit_leads(id), action_type text not null,
  result text, memo text, actor_name text, created_at timestamptz not null default now());
create table public.delivery_route_stops(id uuid primary key default gen_random_uuid(), company_id uuid not null, lead_id uuid);
create table public.admin_audit_logs(id uuid primary key default gen_random_uuid(), actor_user_id uuid, company_id uuid, action text not null, target_type text, target_id uuid, metadata jsonb not null default '{}', created_at timestamptz not null default now());
-- CX-F3c(20261227-cx-f3c-store-signup-lead.sql)의 정규화 함수와 같은 정의(의존 확인용 시험 복사).
create function public.signup_lead_text_v2(p_value text) returns text language sql immutable parallel safe set search_path = public, pg_temp as $$
 select regexp_replace(regexp_replace(lower(normalize(coalesce(p_value,''), NFKC)), '\([^)]*\)', '', 'g'), '[^0-9a-z가-힣]', '', 'g') $$;
create function public.signup_lead_road_v2(p_value text) returns text language sql immutable parallel safe set search_path = public, pg_temp as $$
 select coalesce(m[1] || ':' || m[2], '') from (select regexp_match(regexp_replace(normalize(coalesce(p_value,''), NFKC), '\([^)]*\)', ' ', 'g'), '([가-힣0-9·.]+(?:대로|로|길))\s*(\d+(?:-\d+)?)(?!\d)') m) s $$;

-- 회사 A: c1 사업자번호 일치, c2 상호+도로명 일치(띄어쓰기·괄호 지점명 차이), c3 상호+30m, c4 후보 둘(애매), c5 리드 없음(새로 만듦),
-- c6 이미 연결됨, c7 다른 거래처에 연결된 리드와만 일치(충돌). 회사 B: 같은 사업자번호지만 건드리면 안 됨.
insert into public.normalized_customers(id, company_id, customer_name, business_registration_number, representative_name, address, phone, owner_mobile, latitude, longitude) values
 ('c0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','합성 일번','000-00-00011','김합성','서울 합성구 합성로 1','0200000001','01000000001',37.5,127.0),
 ('c0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000001','합성 이번 (본점)',null,null,'서울 합성구 합성대로 22, 1층',null,null,37.51,127.01),
 ('c0000000-0000-4000-8000-000000000003','a0000000-0000-4000-8000-000000000001','합성삼번',null,null,'경기 어딘가',null,null,37.52,127.02),
 ('c0000000-0000-4000-8000-000000000004','a0000000-0000-4000-8000-000000000001','합성사번',null,null,'서울 합성구 합성길 4',null,null,null,null),
 ('c0000000-0000-4000-8000-000000000005','a0000000-0000-4000-8000-000000000001','합성오번','000-00-00055','박합성','서울 합성구 새로 5','0200000005','01000000005',37.55,127.05),
 ('c0000000-0000-4000-8000-000000000006','a0000000-0000-4000-8000-000000000001','합성육번',null,null,null,null,null,null,null),
 ('c0000000-0000-4000-8000-000000000007','a0000000-0000-4000-8000-000000000001','합성칠번','000-00-00077',null,null,null,null,null,null),
 ('c0000000-0000-4000-8000-000000000008','a0000000-0000-4000-8000-000000000001','합성팔번',null,null,null,null,null,null,null),
 ('c0000000-0000-4000-8000-000000000009','b0000000-0000-4000-8000-000000000002','남의 회사','000-00-00011',null,null,null,null,null,null);
insert into public.business_permit_leads(id, company_id, business_name, business_number, address, latitude, longitude, matched_customer_id, status, phone) values
 ('10000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','다른이름','0000000011','서울 합성구 합성로 1',37.5,127.0,null,'신규 수집','0200000009'),
 ('10000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000001','합성이번','', '서울 합성구 합성대로 22',37.6,127.6,null,'신규 수집',null),
 ('10000000-0000-4000-8000-000000000003','a0000000-0000-4000-8000-000000000001','합성 삼번',null,'서울 다른 곳',37.52015,127.02010,null,'신규 수집',null),
 ('10000000-0000-4000-8000-000000000041','a0000000-0000-4000-8000-000000000001','합성사번',null,'서울 합성구 합성길 4',null,null,null,'신규 수집',null),
 ('10000000-0000-4000-8000-000000000042','a0000000-0000-4000-8000-000000000001','합성사번',null,'서울 합성구 합성길 4',null,null,null,'신규 수집',null),
 ('10000000-0000-4000-8000-000000000006','a0000000-0000-4000-8000-000000000001','합성육번',null,null,null,null,'c0000000-0000-4000-8000-000000000006','기존 거래처',null),
 ('10000000-0000-4000-8000-000000000007','a0000000-0000-4000-8000-000000000001','합성칠번','0000000077',null,null,null,'c0000000-0000-4000-8000-000000000008','기존 거래처',null),
 ('10000000-0000-4000-8000-000000000091','b0000000-0000-4000-8000-000000000002','남의 리드','0000000011',null,null,null,null,'신규 수집',null);
insert into public.delivery_route_stops(company_id, lead_id) values ('a0000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001');

set maju.customer_lead_company = 'a0000000-0000-4000-8000-000000000001';
\ir ../../docs/sql-drafts/20261227-customer-lead-link.sql
-- 두 번 돌려도 이미 연결된 곳은 그대로(already).
\ir ../../docs/sql-drafts/20261227-customer-lead-link.sql
reset maju.customer_lead_company;

do $$ declare r record; begin
  select * into r from public.business_permit_leads where id='10000000-0000-4000-8000-000000000001';
  if r.matched_customer_id <> 'c0000000-0000-4000-8000-000000000001' or r.matched_customer_method <> 'business_number' or r.status <> '기존 거래처' then raise exception 'bizno_link %', row_to_json(r); end if;
  if r.representative_name <> '김합성' or r.owner_mobile_phone <> '01000000001' or r.phone <> '0200000009' then raise exception 'fill_blanks_only %', row_to_json(r); end if;
  if (select matched_customer_id from public.business_permit_leads where id='10000000-0000-4000-8000-000000000002') is distinct from 'c0000000-0000-4000-8000-000000000002' then raise exception 'name_road_link'; end if;
  if (select matched_customer_id from public.business_permit_leads where id='10000000-0000-4000-8000-000000000003') is distinct from 'c0000000-0000-4000-8000-000000000003' then raise exception 'name_nearby_link'; end if;
  if exists(select 1 from public.business_permit_leads where id in ('10000000-0000-4000-8000-000000000041','10000000-0000-4000-8000-000000000042') and matched_customer_id is not null) then raise exception 'ambiguous_linked'; end if;
  if (select count(*) from public.lead_actions where action_type='customer_link_review' and lead_id in ('10000000-0000-4000-8000-000000000041','10000000-0000-4000-8000-000000000042')) <> 4 then raise exception 'ambiguous_review_count'; end if;
  select * into r from public.business_permit_leads where matched_customer_id='c0000000-0000-4000-8000-000000000005';
  if r.source <> 'existing_customer' or r.status <> '기존 거래처' or r.matched_customer_method <> 'customer_link' or r.business_number <> '0000000055' or r.store_phone <> '0200000005' or r.latitude <> 37.55 then raise exception 'created_lead %', row_to_json(r); end if;
  if (select count(*) from public.business_permit_leads where matched_customer_id='c0000000-0000-4000-8000-000000000006') <> 1 then raise exception 'already_dup'; end if;
  if (select matched_customer_id from public.business_permit_leads where id='10000000-0000-4000-8000-000000000007') <> 'c0000000-0000-4000-8000-000000000008' then raise exception 'conflict_overwritten'; end if;
  -- c7: 사업자번호 리드가 다른 거래처 것 → 충돌로 남기고 새 리드도 만들지 않음.
  if exists(select 1 from public.business_permit_leads where matched_customer_id='c0000000-0000-4000-8000-000000000007') then raise exception 'conflict_created'; end if;
  -- c8은 리드 007에 이미 연결 → already.
  if (select matched_customer_id from public.business_permit_leads where id='10000000-0000-4000-8000-000000000091') is not null then raise exception 'other_company_touched'; end if;
  if exists(select 1 from public.business_permit_leads where company_id='b0000000-0000-4000-8000-000000000002' and source='existing_customer') then raise exception 'other_company_created'; end if;
  if (select count(*) from public.admin_audit_logs where action='db_migration_applied') <> 2 then raise exception 'audit_count'; end if;
  if (select (metadata->>'linked')::int + (metadata->>'created')::int from public.admin_audit_logs order by created_at, id limit 1) <> 4 then raise exception 'audit_first_counts'; end if;
  if (select (metadata->>'already')::int from public.admin_audit_logs order by created_at desc, id desc limit 1) < 6 then raise exception 'audit_second_already'; end if;
  if has_table_privilege('anon','public.customer_lead_link_log_20261227','select') then raise exception 'log_acl'; end if;
  if has_function_privilege('anon','public.link_customer_lead_v1(uuid,uuid)','execute') then raise exception 'fn_acl'; end if;
end $$;

-- 회사 설정이 비면 아무 회사도 건드리지 않는다.
\ir ../../docs/sql-drafts/20261227-customer-lead-link.sql
do $$ begin
  if (select (metadata->>'linked')::int + (metadata->>'created')::int + (metadata->>'already')::int from public.admin_audit_logs order by created_at desc, id desc limit 1) <> 0 then raise exception 'empty_company_touched'; end if;
end $$;

\ir ../../docs/sql-drafts/20261227-customer-lead-link.down.sql
do $$ declare r record; begin
  select * into r from public.business_permit_leads where id='10000000-0000-4000-8000-000000000001';
  if r.matched_customer_id is not null or r.status <> '신규 수집' or r.representative_name is not null or r.owner_mobile_phone is not null then raise exception 'down_restore %', row_to_json(r); end if;
  if exists(select 1 from public.business_permit_leads where source='existing_customer') then raise exception 'down_created_left'; end if;
  if (select matched_customer_id from public.business_permit_leads where id='10000000-0000-4000-8000-000000000006') <> 'c0000000-0000-4000-8000-000000000006' then raise exception 'down_touched_prelinked'; end if;
  if exists(select 1 from public.lead_actions where action_type in ('customer_link','customer_link_review')) then raise exception 'down_actions_left'; end if;
  if to_regclass('public.customer_lead_link_log_20261227') is not null then raise exception 'down_log_left'; end if;
  if to_regprocedure('public.link_customer_lead_v1(uuid,uuid)') is not null then raise exception 'down_fn_left'; end if;
end $$;
select 'customer lead link PG17 ok' as result;
