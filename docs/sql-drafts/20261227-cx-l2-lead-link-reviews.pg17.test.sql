\set ON_ERROR_STOP on
create extension if not exists pgcrypto;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
end $$;

create table public.normalized_customers(
  id uuid primary key, company_id uuid not null, customer_name text not null, business_name text,
  business_registration_number text, representative_name text, address text, phone text, owner_mobile text,
  duplicate_of uuid, latitude numeric, longitude numeric
);
create table public.store_profiles(id uuid primary key, representative_name text, base_address text, address_detail text);
create table public.store_accounts(id uuid primary key, company_id uuid not null, customer_id uuid not null, store_profile_id uuid, status text default 'active');
create table public.business_permit_leads(
  id uuid primary key, company_id uuid not null, business_name text, business_number text, representative_name text,
  address text, phone text, owner_mobile_phone text, store_phone text, status text, latitude numeric, longitude numeric,
  matched_customer_id uuid, matched_customer_at timestamptz, matched_customer_method text, matched_customer_confidence int,
  merged_into_lead_id uuid, updated_at timestamptz default now()
);
create table public.lead_actions(
  id uuid primary key default gen_random_uuid(), company_id uuid not null, lead_id uuid not null, action_type text not null,
  result text, memo text, actor_name text, created_at timestamptz not null default clock_timestamp(),
  voided_at timestamptz, voided_by text, void_reason text
);
create table public.store_signup_lead_finalizations(
  company_id uuid not null, store_account_id uuid not null, result jsonb not null, created_at timestamptz default now(),
  primary key(company_id,store_account_id)
);
create table public.admin_audit_logs(
  id uuid primary key default gen_random_uuid(), actor_user_id uuid, company_id uuid, action text not null,
  target_type text, target_id uuid, metadata jsonb default '{}', created_at timestamptz default now()
);
create function public.finalize_store_signup_v1(uuid,uuid,text,uuid default null) returns jsonb language sql as $$ select '{}'::jsonb $$;

\ir 20261227-cx-l2-lead-link-reviews.sql

insert into normalized_customers(id,company_id,customer_name,business_name,business_registration_number,representative_name,address,phone,owner_mobile) values
 ('10000000-0000-4000-8000-000000000001','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','A매장',null,'1234567890','새대표','새주소','0212345678','01012345678'),
 ('10000000-0000-4000-8000-000000000002','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','동명매장',null,null,null,null,null,null),
 ('10000000-0000-4000-8000-000000000003','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','동명매장',null,null,null,null,null,null),
 ('10000000-0000-4000-8000-000000000004','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','A매장',null,null,null,null,null,null),
 ('10000000-0000-4000-8000-000000000005','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','가입매장',null,null,'가입대표','가입주소',null,null),
 ('10000000-0000-4000-8000-000000000007','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','내부거래처명','사업자번호충돌매장',null,null,null,null,null);
insert into store_profiles values('20000000-0000-4000-8000-000000000001','프로필대표','프로필주소','101호');
insert into store_accounts values('30000000-0000-4000-8000-000000000001','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','10000000-0000-4000-8000-000000000005','20000000-0000-4000-8000-000000000001','active');
insert into business_permit_leads(id,company_id,business_name,representative_name,address,status) values
 ('40000000-0000-4000-8000-000000000001','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','A후보1','기존대표','기존주소','상담'),
 ('40000000-0000-4000-8000-000000000002','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','A후보2',null,null,'상담'),
 ('40000000-0000-4000-8000-000000000003','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','동명후보',null,null,'상담'),
 ('40000000-0000-4000-8000-000000000004','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','타사후보',null,null,'상담'),
 ('40000000-0000-4000-8000-000000000005','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','가입후보',null,null,'상담'),
 ('40000000-0000-4000-8000-000000000006','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','충돌후보',null,null,'상담'),
 ('40000000-0000-4000-8000-000000000009','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','사업자번호충돌후보',null,null,'상담');
insert into lead_actions(company_id,lead_id,action_type,result,memo,actor_name,created_at) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','40000000-0000-4000-8000-000000000001','customer_link_review','확인 필요','거래처 연결 확인 필요 · 거래처: A매장 · 후보: x','시스템','2026-12-27 01:00+00'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','40000000-0000-4000-8000-000000000002','customer_link_review','확인 필요','거래처 연결 확인 필요 · 거래처: A매장 · 후보: x','시스템','2026-12-27 01:00+00'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','40000000-0000-4000-8000-000000000003','customer_link_review','확인 필요','거래처 연결 확인 필요 · 거래처: 동명매장 · 후보: x','시스템','2026-12-27 02:00+00'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','40000000-0000-4000-8000-000000000004','customer_link_review','확인 필요','거래처 연결 확인 필요 · 거래처: A매장 · 후보: x','시스템','2026-12-27 03:00+00'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','40000000-0000-4000-8000-000000000005','store_signup_review','확인 필요','가입 매장 연결 확인 필요','시스템','2026-12-27 04:00+00'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','40000000-0000-4000-8000-000000000009','customer_link_review','거래처 연결 확인 필요','거래처 사업자번호가 다른 리드에 이미 있음 · 거래처: 사업자번호충돌매장','시스템','2026-12-27 04:30+00');
insert into store_signup_lead_finalizations values(
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','30000000-0000-4000-8000-000000000001',
 '{"match":"ambiguous","candidateIds":["40000000-0000-4000-8000-000000000005"]}',now()
);

do $$
declare r jsonb; ok boolean;
begin
  select jsonb_agg(to_jsonb(x)) into r from public.list_lead_link_reviews_v1('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') x;
  assert jsonb_array_length(r)=4, '1 company-scoped unresolved reviews include business-number conflict';
  assert not r::text like '%40000000-0000-4000-8000-000000000004%', '2 other-company candidate hidden';
  assert r::text like '%10000000-0000-4000-8000-000000000007%', '2b v2 business-name review keeps stable customer ownership';

  perform * from public.resolve_lead_link_review_v1('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','40000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001',null,'관리자');
  assert (select matched_customer_id from business_permit_leads where id='40000000-0000-4000-8000-000000000002')='10000000-0000-4000-8000-000000000001', '3 chosen lead linked';
  assert (select representative_name from business_permit_leads where id='40000000-0000-4000-8000-000000000002')='새대표', '4 blank fields filled';
  assert (select representative_name from business_permit_leads where id='40000000-0000-4000-8000-000000000001')='기존대표', '5 nonchosen and existing values preserved';
  assert (select count(*) from lead_actions where lead_id in ('40000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002') and action_type='customer_link_review' and voided_at is not null)=2, '6 all candidates finished';
  assert exists(select 1 from admin_audit_logs where action='lead_link_review_resolved' and company_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), '7 audit recorded';

  ok:=false; begin perform * from public.resolve_lead_link_review_v1('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','40000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000002',null,'관리자'); exception when others then ok:=sqlerrm like '%lead_link_review_ambiguous_customer%'; end;
  assert ok, '8 duplicate customer name blocked';
  assert (select matched_customer_id is null from business_permit_leads where id='40000000-0000-4000-8000-000000000003'), '9 blocked attempt does not link';

  update business_permit_leads set matched_customer_id='10000000-0000-4000-8000-000000000001' where id='40000000-0000-4000-8000-000000000006';
  insert into lead_actions(company_id,lead_id,action_type,memo,created_at) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','40000000-0000-4000-8000-000000000006','customer_link_review','거래처: 가입매장 · 후보: x',now());
  ok:=false; begin perform * from public.resolve_lead_link_review_v1('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','40000000-0000-4000-8000-000000000006','10000000-0000-4000-8000-000000000005',null,'관리자'); exception when others then ok:=sqlerrm like '%lead_link_review_conflict%'; end;
  assert ok, '10 existing other-customer link blocked';

  perform * from public.resolve_lead_link_review_v1('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','40000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000005',null,'관리자');
  assert (select address from business_permit_leads where id='40000000-0000-4000-8000-000000000005')='프로필주소 101호', '11 signup profile blanks filled';
end $$;

do $$ begin
  raise notice 'CX-L2 lead link reviews PG17 PASS (12 checks before concurrency)';
end $$;
