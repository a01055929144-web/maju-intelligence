-- 되돌리기: 링크에 저장된 판만 받던 원래 본문(12/27 21:0x 운영 pg_get_functiondef 그대로).
begin;
set local lock_timeout = '5s';
create or replace function public.prepare_public_store_owner_activation_v1(p_company_id uuid, p_document_id uuid, p_document_version_id uuid, p_share_link_id uuid, p_idempotency_key uuid, p_invite_token_hash text)
 returns jsonb
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare v_request public.store_owner_activation_requests%rowtype;
begin
  if p_invite_token_hash is null or p_invite_token_hash !~ '^[0-9a-f]{64}$' then raise exception 'invalid_store_owner_activation'; end if;
  perform 1 from public.pricing_document_share_links l
    join public.pricing_documents d on d.company_id=l.company_id and d.id=l.document_id and d.archived_at is null
    join public.pricing_document_versions v on v.company_id=l.company_id and v.document_id=l.document_id and v.id=l.document_version_id
    where l.company_id=p_company_id and l.id=p_share_link_id and l.document_id=p_document_id and l.document_version_id=p_document_version_id
      and l.revoked_at is null and l.expires_at>clock_timestamp()
      and coalesce(v.content->>'validUntil','')~'^\d{4}-\d{2}-\d{2}$'
      and (v.content->>'validUntil')::date >= (clock_timestamp() at time zone 'Asia/Seoul')::date for share of l;
  if not found then raise exception 'public_document_onboarding_not_available'; end if;
  select * into v_request from public.store_owner_activation_requests where company_id=p_company_id and public_idempotency_key=p_idempotency_key for update;
  if found then
    if v_request.document_id<>p_document_id or v_request.document_version_id<>p_document_version_id or v_request.share_link_id<>p_share_link_id
      then raise exception 'public_store_retry_mismatch'; end if;
    if v_request.consumed_at is not null or v_request.cancelled_at is not null or v_request.expires_at<=clock_timestamp() then raise exception 'store_owner_activation_not_available'; end if;
    update public.store_owner_activation_requests set invite_token_hash=p_invite_token_hash where id=v_request.id returning * into v_request;
  else
    insert into public.store_owner_activation_requests(company_id,invite_token_hash,public_idempotency_key,document_id,document_version_id,share_link_id)
    values(p_company_id,p_invite_token_hash,p_idempotency_key,p_document_id,p_document_version_id,p_share_link_id) returning * into v_request;
  end if;
  return jsonb_build_object('customerId',null,'storeAccountId',v_request.store_account_id,'expiresAt',v_request.expires_at);
end $function$;
commit;
