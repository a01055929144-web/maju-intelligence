-- 12/27 21:0x 장애: 단가표 QR(/c/js) → [카카오로 시작] → "개통 요청을 확인하지 못했습니다".
-- 원인: CX-140(COMPANY_LINK_UNIFY) 이후 공개 링크는 같은 주소로 **문서의 최신 게시본**을 연다(링크 행은 처음 판을 그대로 가리킴).
--   화면·가입 요청(intent)은 최신판(v10, 기한 12/31)을 쓰는데, prepare_public_store_owner_activation_v1은
--   `l.document_version_id = p_document_version_id`(링크에 저장된 처음 판, 기한 11/30)만 받아 막았다.
-- 고침: 링크가 가리키는 판 **또는 그 문서의 최신 게시본**이면 받는다(앱 latestDocumentShareHead와 같은 기준:
--   published_at not null, version 내림차순 첫 판). 기한 검사는 받은 판 기준 그대로. 다른 문서·옛 중간판은 계속 막는다.
-- 서명·이름 그대로(앱 변경 없음). Draft only; do not run without DB approval.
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
    join public.pricing_document_versions v on v.company_id=l.company_id and v.document_id=l.document_id and v.id=p_document_version_id
    where l.company_id=p_company_id and l.id=p_share_link_id and l.document_id=p_document_id
      and (l.document_version_id=p_document_version_id or v.id=(
        select lv.id from public.pricing_document_versions lv
         where lv.company_id=l.company_id and lv.document_id=l.document_id and lv.published_at is not null
         order by lv.version desc limit 1))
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

insert into public.admin_audit_logs(action, target_type, metadata)
values ('db_migration_applied', 'sql_draft', jsonb_build_object('file', 'docs/sql-drafts/20261227-public-onboarding-latest-version.sql'));
commit;
