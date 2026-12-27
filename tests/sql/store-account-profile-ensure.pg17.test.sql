\set ON_ERROR_STOP on
do $$ begin
  if current_database()<>'store_profile_ensure_test' or current_setting('server_version_num')::int/10000<>17
    then raise exception 'disposable_store_profile_ensure_pg17_required'; end if;
end $$;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
end $$;
-- Synthetic minimal tables with the production checks that matter here.
create table public.normalized_customers (id uuid primary key, company_id uuid not null, customer_name text, address text,
  delivery_base_address text, delivery_address_detail text, representative_name text, access_note text,
  delivery_contact_phone text, phone text, preferred_delivery_time text);
create table public.store_profiles (id uuid primary key default gen_random_uuid(), store_name text not null check (length(btrim(store_name)) between 1 and 100 and store_name=btrim(store_name)),
  business_registration_number text check (business_registration_number ~ '^\d{10}$'), business_status text not null,
  base_address text, address_detail text, representative_name text, access_note text, delivery_contact_phone text, preferred_delivery_time text,
  origin text not null check (origin in ('direct','link','backfill')), backfilled_from_store_account_id uuid unique,
  terms_version text not null, terms_accepted_at timestamptz not null,
  check ((origin='backfill') = (backfilled_from_store_account_id is not null)),
  check (business_registration_number is not null or business_status='registration_pending'));
create table public.store_accounts (id uuid primary key, company_id uuid not null, customer_id uuid not null, business_registration_number text,
  business_status text not null, terms_version text not null, terms_accepted_at timestamptz not null, store_profile_id uuid references store_profiles(id),
  updated_at timestamptz not null default now(), unique(company_id, store_profile_id));
create table public.store_account_members (id uuid primary key default gen_random_uuid(), company_id uuid not null, store_account_id uuid not null,
  auth_user_id uuid, role text not null, status text not null, joined_at timestamptz);
create table public.store_profile_members (id uuid primary key default gen_random_uuid(), store_profile_id uuid not null references store_profiles(id),
  auth_user_id uuid not null, role text not null, status text not null default 'active', joined_at timestamptz not null default clock_timestamp());
create table public.admin_audit_logs (action text, target_type text, metadata jsonb);
grant usage on schema public to service_role;
grant select, insert, update on all tables in schema public to service_role;
-- An already-orphaned pre-opening account (the 12/28 state) and one with a profile.
insert into normalized_customers values
  ('c0000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','synthetic store',null,'synthetic road 1',null,'synthetic owner',null,null,'00000000000',null),
  ('c0000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','synthetic linked',null,'synthetic road 2','2f',null,null,null,null,null),
  ('c0000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','synthetic new',null,'synthetic road 3',null,null,'door',null,null,null);
insert into store_profiles(id,store_name,business_status,origin,terms_version,terms_accepted_at) values
  ('d0000000-0000-4000-8000-000000000002','synthetic linked','registration_pending','direct','v1',now());
insert into store_accounts(id,company_id,customer_id,business_status,terms_version,terms_accepted_at,store_profile_id) values
  ('a0000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000001','registration_pending','v1',now(),null),
  ('a0000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000002','registration_pending','v1',now(),'d0000000-0000-4000-8000-000000000002');
insert into store_account_members(company_id,store_account_id,auth_user_id,role,status,joined_at) values
  ('00000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','e0000000-0000-4000-8000-000000000001','owner','active',now()),
  ('00000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000002','e0000000-0000-4000-8000-000000000002','owner','active',now());
\ir ../../docs/sql-drafts/20261228-store-account-profile-ensure.sql
do $$ declare p uuid; begin
  -- backfill linked the orphan with its owner and customer values; the linked account is untouched
  select store_profile_id into p from store_accounts where id='a0000000-0000-4000-8000-000000000001';
  if p is null or (select store_name<>'synthetic store' or base_address<>'synthetic road 1' or address_detail is not null
      or representative_name<>'synthetic owner' or delivery_contact_phone<>'00000000000' or business_status<>'registration_pending' from store_profiles where id=p)
    then raise exception 'backfill_profile_wrong'; end if;
  if (select count(*) from store_profile_members where store_profile_id=p and role='owner')<>1 then raise exception 'owner_not_copied'; end if;
  if (select store_profile_id from store_accounts where id='a0000000-0000-4000-8000-000000000002')<>'d0000000-0000-4000-8000-000000000002'
    or exists(select 1 from store_profile_members where store_profile_id='d0000000-0000-4000-8000-000000000002') then raise exception 'linked_account_changed'; end if;
  if (select count(*) from admin_audit_logs)<>1 then raise exception 'audit_missing'; end if;
end $$;
-- New pre-opening signup: account then owner member → trigger creates and links the profile.
set role service_role;
insert into store_accounts(id,company_id,customer_id,business_status,terms_version,terms_accepted_at) values
  ('a0000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000003','registration_pending','v1',now());
insert into store_account_members(company_id,store_account_id,auth_user_id,role,status,joined_at) values
  ('00000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000003','e0000000-0000-4000-8000-000000000003','owner','active',now());
-- second member does not create a second profile
insert into store_account_members(company_id,store_account_id,auth_user_id,role,status,joined_at) values
  ('00000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000003','e0000000-0000-4000-8000-000000000004','staff','active',now());
reset role;
do $$ declare p uuid; begin
  select store_profile_id into p from store_accounts where id='a0000000-0000-4000-8000-000000000003';
  if p is null or (select access_note<>'door' from store_profiles where id=p) then raise exception 'trigger_did_not_link'; end if;
  if (select count(*) from store_profiles where backfilled_from_store_account_id='a0000000-0000-4000-8000-000000000003')<>1 then raise exception 'duplicate_profile'; end if;
  if (select count(*) from store_profile_members where store_profile_id=p)<>1 then raise exception 'second_member_should_not_be_copied_by_trigger'; end if;
  -- idempotent direct call
  if public.ensure_store_account_profile_v1('00000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000003')<>p then raise exception 'not_idempotent'; end if;
  if has_function_privilege('anon','public.ensure_store_account_profile_v1(uuid,uuid)','EXECUTE')
    or has_function_privilege('authenticated','public.ensure_store_account_profile_v1(uuid,uuid)','EXECUTE')
    or not has_function_privilege('service_role','public.ensure_store_account_profile_v1(uuid,uuid)','EXECUTE') then raise exception 'acl_wrong'; end if;
end $$;
\ir ../../docs/sql-drafts/20261228-store-account-profile-ensure.down.sql
do $$ begin
  if to_regprocedure('public.ensure_store_account_profile_v1(uuid,uuid)') is not null
    or exists(select 1 from pg_trigger where tgname='ensure_store_account_profile_on_member') then raise exception 'down_incomplete'; end if;
  if exists(select 1 from store_accounts where store_profile_id is null) then raise exception 'down_removed_profiles'; end if;
end $$;
\echo 'store account profile ensure PG17 OK'
