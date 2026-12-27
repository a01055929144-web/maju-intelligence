\set ON_ERROR_STOP on
do $$ begin
  if current_database()<>'public_owner_detail_test' or current_setting('server_version_num')::int/10000<>17
    then raise exception 'disposable_public_owner_detail_pg17_required'; end if;
end $$;
-- Synthetic minimal tables; only the columns the function reads or writes.
create table public.store_owner_activation_requests (id uuid primary key, company_id uuid not null, store_account_id uuid,
  invite_token_hash text unique, public_idempotency_key text, consumed_at timestamptz, cancelled_at timestamptz,
  expires_at timestamptz not null, store_name text, representative_name text, address text, delivery_base_address text,
  delivery_address_detail text, phone text, business_registration_number text);
create table public.normalized_customers (company_id uuid, business_registration_number text);
create table public.store_accounts (company_id uuid, business_registration_number text);
create table public.admin_audit_logs (action text, target_type text, metadata jsonb);
\ir ../../docs/sql-drafts/20261227-public-owner-detail-optional.down.sql
insert into store_owner_activation_requests(id,company_id,invite_token_hash,public_idempotency_key,expires_at) values
  ('a0000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',repeat('1',64),'k1',now()+interval '1 hour'),
  ('a0000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001',repeat('2',64),'k2',now()+interval '1 hour'),
  ('a0000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001',repeat('3',64),'k3',now()+interval '1 hour');
-- Before: empty detail is refused (reproduces the 12/27 incident).
do $$ begin
  perform complete_public_store_owner_profile_v2(repeat('1',64),'synthetic store','synthetic owner','synthetic road 1','synthetic road 1','',repeat('0',11),null);
  raise exception 'old_body_accepted_empty_detail';
exception when raise_exception then if sqlerrm<>'public_store_profile_required' then raise; end if; end $$;
\ir ../../docs/sql-drafts/20261227-public-owner-detail-optional.sql
do $$ begin
  -- empty detail accepted, stored as null
  perform complete_public_store_owner_profile_v2(repeat('1',64),'synthetic store','synthetic owner','synthetic road 1','synthetic road 1','',repeat('0',11),null);
  if (select delivery_address_detail is not null or address<>'synthetic road 1' from store_owner_activation_requests where invite_token_hash=repeat('1',64))
    then raise exception 'empty_detail_not_stored_as_null'; end if;
  -- same retry is idempotent
  perform complete_public_store_owner_profile_v2(repeat('1',64),'synthetic store','synthetic owner','synthetic road 1','synthetic road 1',null,repeat('0',11),null);
  -- with detail still works
  perform complete_public_store_owner_profile_v2(repeat('2',64),'synthetic store','synthetic owner','synthetic road 1 suite 2','synthetic road 1','suite 2',repeat('0',11),null);
  if (select delivery_address_detail<>'suite 2' from store_owner_activation_requests where invite_token_hash=repeat('2',64))
    then raise exception 'detail_not_stored'; end if;
  -- mismatched full address still refused
  begin
    perform complete_public_store_owner_profile_v2(repeat('3',64),'synthetic store','synthetic owner','other road','synthetic road 1','',repeat('0',11),null);
    raise exception 'mismatched_address_accepted';
  exception when raise_exception then if sqlerrm<>'public_store_profile_required' then raise; end if; end;
  -- base address still required
  begin
    perform complete_public_store_owner_profile_v2(repeat('3',64),'synthetic store','synthetic owner','','','',repeat('0',11),null);
    raise exception 'empty_base_accepted';
  exception when raise_exception then if sqlerrm<>'public_store_profile_required' then raise; end if; end;
  if (select count(*) from admin_audit_logs)<>1 then raise exception 'audit_missing'; end if;
end $$;
\ir ../../docs/sql-drafts/20261227-public-owner-detail-optional.down.sql
do $$ begin
  begin
    perform complete_public_store_owner_profile_v2(repeat('3',64),'synthetic store','synthetic owner','synthetic road 1','synthetic road 1','',repeat('0',11),null);
    raise exception 'down_did_not_restore';
  exception when raise_exception then if sqlerrm<>'public_store_profile_required' then raise; end if; end;
end $$;
\echo 'public owner detail optional PG17 OK'
