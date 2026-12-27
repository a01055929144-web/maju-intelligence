\set ON_ERROR_STOP on
-- 12/27 공개 링크 최신판 가입 초안 시험(버리는 PG17 DB). 합성 값만.
do $$ begin if current_setting('server_version_num')::int / 10000 <> 17 then raise exception 'pg17_required'; end if; end $$;
create table public.pricing_documents(company_id uuid, id uuid primary key, archived_at timestamptz);
create table public.pricing_document_versions(id uuid primary key, company_id uuid, document_id uuid, version int, content jsonb, published_at timestamptz);
create table public.pricing_document_share_links(id uuid primary key, company_id uuid, document_id uuid, document_version_id uuid, revoked_at timestamptz, expires_at timestamptz);
create table public.store_owner_activation_requests(id uuid primary key default gen_random_uuid(), company_id uuid, invite_token_hash text, public_idempotency_key uuid,
  document_id uuid, document_version_id uuid, share_link_id uuid, store_account_id uuid, consumed_at timestamptz, cancelled_at timestamptz, expires_at timestamptz not null default now() + interval '1 day');
create table public.admin_audit_logs(id uuid primary key default gen_random_uuid(), actor_user_id uuid, company_id uuid, action text, target_type text, target_id uuid, metadata jsonb default '{}', created_at timestamptz default now());
insert into public.pricing_documents values ('a0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000001',null),('a0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000002',null);
-- v1 기한 지남(링크가 가리킴), v2 중간판(기한 남음), v3 최신(기한 남음), 다른 문서 v9.
insert into public.pricing_document_versions values
 ('e0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000001',1,'{"validUntil":"2000-01-31"}',now()),
 ('e0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000001',2,'{"validUntil":"2999-12-31"}',now()),
 ('e0000000-0000-4000-8000-000000000003','a0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000001',3,'{"validUntil":"2999-12-31"}',now()),
 ('e0000000-0000-4000-8000-000000000004','a0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000001',4,'{"validUntil":"2999-12-31"}',null),
 ('e0000000-0000-4000-8000-000000000009','a0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000002',1,'{"validUntil":"2999-12-31"}',now());
insert into public.pricing_document_share_links values ('f0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000001','e0000000-0000-4000-8000-000000000001',null,now()+interval '30 days');
\ir ../../docs/sql-drafts/20261227-public-onboarding-latest-version.sql
create function pg_temp.try(p_version uuid, p_key uuid) returns text language plpgsql as $$ begin
  perform public.prepare_public_store_owner_activation_v1('a0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000001',p_version,'f0000000-0000-4000-8000-000000000001',p_key,repeat('a',64));
  return 'ok'; exception when others then return sqlerrm; end $$;
do $$ begin
  if pg_temp.try('e0000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000003') <> 'ok' then raise exception 'latest_rejected'; end if;
  if pg_temp.try('e0000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001') <> 'public_document_onboarding_not_available' then raise exception 'expired_link_version_accepted'; end if;
  if pg_temp.try('e0000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002') <> 'public_document_onboarding_not_available' then raise exception 'middle_version_accepted'; end if;
  if pg_temp.try('e0000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000004') <> 'public_document_onboarding_not_available' then raise exception 'unpublished_accepted'; end if;
  if pg_temp.try('e0000000-0000-4000-8000-000000000009','10000000-0000-4000-8000-000000000009') <> 'public_document_onboarding_not_available' then raise exception 'other_document_accepted'; end if;
  if (select document_version_id from public.store_owner_activation_requests where public_idempotency_key='10000000-0000-4000-8000-000000000003') <> 'e0000000-0000-4000-8000-000000000003' then raise exception 'request_version'; end if;
  if (select count(*) from public.store_owner_activation_requests) <> 1 then raise exception 'request_count'; end if;
end $$;
\ir ../../docs/sql-drafts/20261227-public-onboarding-latest-version.down.sql
do $$ begin
  if pg_temp.try('e0000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000033') <> 'public_document_onboarding_not_available' then raise exception 'down_not_restored'; end if;
end $$;
select 'public onboarding latest version PG17 ok' as result;
