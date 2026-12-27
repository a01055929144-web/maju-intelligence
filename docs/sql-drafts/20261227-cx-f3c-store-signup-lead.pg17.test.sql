-- Synthetic only; isolated empty PG17 database. Real CX-122/CX-142 functions, not RPC stubs.
\set ON_ERROR_STOP on
-- Roles are cluster-wide; earlier dedicated databases in the CI chain already create them.
do $$ begin create role service_role nologin; exception when duplicate_object then null; end $$;
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
-- This disposable fixture mirrors Supabase service_role; no production policy or role is modified.
alter role service_role bypassrls;
create table companies(id uuid primary key);
create table company_members(id uuid primary key,company_id uuid not null,status text default 'active',role text default 'owner',permission_role text,unique(company_id,id));
create table normalized_customers(id uuid primary key,company_id uuid,customer_name text,address text,phone text,business_registration_number text,representative_name text,latitude numeric,longitude numeric);
create table store_profiles(id uuid primary key,status text,store_name text,base_address text,address_detail text,business_registration_number text,representative_name text);
create table app_users(id uuid primary key,kakao_user_id text,name text,phone text);
create table store_accounts(id uuid primary key,company_id uuid not null,customer_id uuid,store_profile_id uuid,business_registration_number text,status text default 'active',business_status text default 'active',customer_review_status text default 'confirmed',updated_at timestamptz default now(),unique(company_id,id));
create table store_account_members(id uuid primary key default gen_random_uuid(),company_id uuid,store_account_id uuid,auth_user_id uuid,status text,role text);
create table store_owner_activation_requests(id uuid primary key default gen_random_uuid(),company_id uuid,store_account_id uuid,customer_id uuid,share_link_id uuid,invite_token_hash text,consumed_at timestamptz,cancelled_at timestamptz,expires_at timestamptz);
create table pricing_document_share_links(id uuid primary key,company_id uuid,lead_id uuid);
create table business_permit_leads(id uuid primary key default gen_random_uuid(),company_id uuid not null,business_name text not null,business_number text,representative_name text,address text,phone text,owner_mobile_phone text check(owner_mobile_phone is null or owner_mobile_phone ~ '^010[0-9]{8}$'),store_phone text,latitude numeric,longitude numeric,source text default 'manual',status text default '신규 수집',merged_into_lead_id uuid,matched_customer_id uuid,matched_customer_at timestamptz,matched_customer_method text,matched_customer_confidence int,updated_at timestamptz default now());
create unique index business_permit_leads_company_bizno_key on business_permit_leads(company_id,business_number) where business_number is not null and business_number<>'';
create table lead_actions(id uuid primary key default gen_random_uuid(),company_id uuid,lead_id uuid not null,action_type text,result text,memo text,actor_name text,created_at timestamptz default clock_timestamp());
\ir 2026-11-18-CX-122-store-price-visibility.sql
\ir 2026-11-24-CX-142-store-signup.sql
\ir 20261227-cx-f3c-store-signup-lead.sql
insert into companies values('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into app_users values('10000000-0000-4000-8000-000000000001','synthetic-kakao','합성 점주','01000001234');
-- Ten synthetic signup accounts; no actual phone, store or business data.
insert into normalized_customers(id,company_id,customer_name,address,phone,business_registration_number,representative_name)
 select ('20000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'00000000-0000-4000-8000-000000000001','합성식당'||n,'서울 합성로 '||n,'0200001234','12345678'||lpad(n::text,2,'0'),'합성 대표' from generate_series(1,10) n;
insert into store_accounts(id,company_id,customer_id) select ('30000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'00000000-0000-4000-8000-000000000001',('20000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,10) n;
insert into store_account_members(company_id,store_account_id,auth_user_id,status,role) select company_id,id,'10000000-0000-4000-8000-000000000001','active','owner' from store_accounts;
grant usage on schema public to service_role;
grant select,insert,update on all tables in schema public to service_role;
-- Public/anon/authenticated must not acquire the new table or functions.
revoke all on store_signup_lead_finalizations from public,anon,authenticated;

set role service_role;
do $$ declare c uuid:='00000000-0000-4000-8000-000000000001'; a uuid:='30000000-0000-4000-8000-000000000001'; r jsonb; l uuid; n int; begin
 r:=finalize_store_signup_v2(c,a,'company_link'); l:=(r->>'leadId')::uuid;
 if r->>'method'<>'created' or r->>'leadLinked'<>'true' then raise exception 'new_lead_not_linked'; end if;
 if not exists(select 1 from business_permit_leads where id=l and source='store_signup' and status='가입함' and owner_mobile_phone='01000001234' and representative_name='합성 대표') then raise exception 'new_fields_missing'; end if;
 select count(*) into n from lead_actions;
 if finalize_store_signup_v2(c,a,'company_link')->>'replayed'<>'true' or (select count(*) from lead_actions)<>n then raise exception 'retry_not_idempotent'; end if;
end $$;
reset role;

-- Authoritative store profile: detailed address is kept separate from the Kakao owner phone.
insert into store_profiles(id,status,store_name,base_address,address_detail,business_registration_number,representative_name)
 values('60000000-0000-4000-8000-000000000002','active','합성식당2','서울 합성로 2','합성 2층','1234567802','합성 대표');
update store_accounts set store_profile_id='60000000-0000-4000-8000-000000000002' where id='30000000-0000-4000-8000-000000000002';
-- Existing business match: fill only blanks, retain conflict and record incoming value once.
insert into business_permit_leads(company_id,business_name,business_number,representative_name) values('00000000-0000-4000-8000-000000000001','기존 상호','1234567802','기존 대표');
do $$ declare r jsonb; l uuid; begin
 r:=finalize_store_signup_v2('00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002','invite'); l:=(r->>'leadId')::uuid;
 if r->>'method'<>'business_number' or not exists(select 1 from business_permit_leads where id=l and representative_name='기존 대표' and address='서울 합성로 2 합성 2층' and owner_mobile_phone='01000001234' and store_phone='0200001234') then raise exception 'fill_or_preserve_failed'; end if;
 if not exists(select 1 from lead_actions where lead_id=l and action_type='store_signup_info' and memo like '가입 정보: %합성 대표%') then raise exception 'conflict_memo_missing'; end if;
end $$;
-- Multiple highest-priority matches remain unlinked, memo per candidate once across retries.
insert into business_permit_leads(company_id,business_name,address) select '00000000-0000-4000-8000-000000000001','합성 식당3 (분점)','서울 합성로 3' from generate_series(1,2);
do $$ declare r jsonb; begin
 r:=finalize_store_signup_v2('00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000003','company_link');
 if r->>'match'<>'ambiguous' or jsonb_array_length(r->'candidateIds')<>2 then raise exception 'ambiguity_lost'; end if;
 perform finalize_store_signup_v2('00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000003','company_link');
 if (select count(*) from lead_actions where action_type='store_signup_review')<>2 then raise exception 'ambiguity_duplicate'; end if;
 if exists(select 1 from business_permit_leads where address='서울 합성로 3' and matched_customer_id is not null) then raise exception 'ambiguous_linked'; end if;
end $$;
-- Foreign company linked-lead injection is ignored even on a consumed activation.
insert into business_permit_leads(id,company_id,business_name,business_number) values('40000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000002','합성식당4','1234567804');
insert into pricing_document_share_links values('50000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000004');
insert into store_owner_activation_requests(company_id,store_account_id,customer_id,share_link_id,invite_token_hash,consumed_at) values('00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000004','50000000-0000-4000-8000-000000000004',repeat('a',64),now());
do $$ declare r jsonb; begin
 r:=finalize_store_signup_v2('00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000004','invite',repeat('a',64));
 if r->>'method'<>'created' or exists(select 1 from business_permit_leads where company_id='00000000-0000-4000-8000-000000000002' and matched_customer_id is not null) then raise exception 'foreign_lead_used'; end if;
 begin perform finalize_store_signup_v2('00000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000005','invite'); raise exception 'foreign_account_accepted'; exception when others then if sqlerrm<>'store_account_not_found' then raise; end if; end;
end $$;
-- Nearby fallback, no road/phone/business shortcut.
update normalized_customers set business_registration_number=null,address=null,phone=null,latitude=37,longitude=127 where customer_name='합성식당5';
insert into business_permit_leads(company_id,business_name,latitude,longitude) values('00000000-0000-4000-8000-000000000001','합성 식당5 (시험점)',37.0002,127);
do $$ begin
 if finalize_store_signup_v2('00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000005','invite')->>'method'<>'name_nearby' then raise exception 'nearby_failed'; end if;
 if has_function_privilege('anon','finalize_store_signup_v2(uuid,uuid,text,text)','execute') or has_function_privilege('authenticated','finalize_store_signup_v2(uuid,uuid,text,text)','execute') or has_table_privilege('anon','store_signup_lead_finalizations','select') then raise exception 'public_privilege'; end if;
end $$;
-- Consumed same-account link wins over a business-number candidate; profile detail and Kakao phone retained.
insert into business_permit_leads(id,company_id,business_name) values('40000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000001','리드별 견적');
insert into business_permit_leads(company_id,business_name,business_number) values('00000000-0000-4000-8000-000000000001','번호 후보','1234567806');
insert into pricing_document_share_links values('50000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000006');
insert into store_owner_activation_requests(company_id,store_account_id,customer_id,share_link_id,invite_token_hash,consumed_at) values('00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000006','20000000-0000-4000-8000-000000000006','50000000-0000-4000-8000-000000000006',repeat('b',64),now());
-- Existing business-number owner is preserved; conflicting incoming number is recorded, not copied.
do $$ begin
 if finalize_store_signup_v2('00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000006','invite',repeat('b',64))->>'method'<>'linked_lead' then raise exception 'linked_priority'; end if;
end $$;
-- Already assigned lead is never moved to another customer.
insert into business_permit_leads(company_id,business_name,business_number,matched_customer_id) values('00000000-0000-4000-8000-000000000001','기존 연결','1234567807','20000000-0000-4000-8000-000000000001');
do $$ begin
 if finalize_store_signup_v2('00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000007','invite')->>'match'<>'conflict' then raise exception 'existing_customer_overwritten'; end if;
end $$;
-- Inactive ownership must fail without a finalization write.
update store_account_members set status='removed' where store_account_id='30000000-0000-4000-8000-000000000010';
do $$ begin
 begin perform finalize_store_signup_v2('00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000010','invite'); raise exception 'inactive_owner_accepted'; exception when others then if sqlerrm<>'store_signup_kakao_owner_required' then raise; end if; end;
 if exists(select 1 from store_signup_lead_finalizations where store_account_id='30000000-0000-4000-8000-000000000010') then raise exception 'rejected_signup_persisted'; end if;
end $$;
update store_account_members set status='active' where store_account_id='30000000-0000-4000-8000-000000000010';
-- A registration number present only on the actual signup account is still used.
update store_accounts set business_registration_number='1234567810' where id='30000000-0000-4000-8000-000000000010';
update normalized_customers set business_registration_number=null where customer_name='합성식당10';
-- Two remaining accounts share one identity for actual concurrent signup checks.
update normalized_customers set customer_name='동시 합성식당',business_registration_number='1234567899',address='서울 동시로 99' where customer_name in ('합성식당8','합성식당9');
select 'CX-F3c sequential signup assertions PASS' as result;
