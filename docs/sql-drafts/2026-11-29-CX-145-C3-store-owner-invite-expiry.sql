-- DRAFT ONLY. Apply after separate operational DB approval.
-- Only company/admin invitations gain seven days. Public document activation keeps its 30-minute default.
begin;
create or replace function public.prepare_store_owner_activation_core_v1(
  p_company_id uuid,p_customer_id uuid,p_prepared_by uuid,p_admin_key text,p_invite_token_hash text
) returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_existing public.store_accounts%rowtype; v_request public.store_owner_activation_requests%rowtype; v_business_number text;
begin
  if p_invite_token_hash is null or p_invite_token_hash !~ '^[0-9a-f]{64}$' then raise exception 'invalid_store_owner_activation'; end if;
  select regexp_replace(coalesce(business_registration_number,''),'\D','','g') into v_business_number
    from public.normalized_customers where company_id=p_company_id and id=p_customer_id for share;
  if not found or length(v_business_number)<>10 then raise exception 'store_customer_business_number_required'; end if;
  select * into v_existing from public.store_accounts where company_id=p_company_id and customer_id=p_customer_id for update;
  if found and not (v_existing.status='closed' or (v_existing.status='active'
    and not exists(select 1 from public.store_account_members where company_id=p_company_id and store_account_id=v_existing.id and role='owner' and status='active')))
    then raise exception 'store_account_exists'; end if;
  update public.store_owner_activation_requests set cancelled_at=clock_timestamp()
    where company_id=p_company_id and customer_id=p_customer_id and consumed_at is null and cancelled_at is null and expires_at<=clock_timestamp();
  if exists(select 1 from public.store_owner_activation_requests where company_id=p_company_id and customer_id=p_customer_id
    and consumed_at is null and cancelled_at is null) then raise exception 'store_owner_activation_pending'; end if;
  insert into public.store_owner_activation_requests(company_id,customer_id,invite_token_hash,prepared_by_company_member_id,prepared_by_admin_key,store_account_id,expires_at)
    values(p_company_id,p_customer_id,p_invite_token_hash,p_prepared_by,p_admin_key,coalesce(v_existing.id,gen_random_uuid()),clock_timestamp()+interval '7 days') returning * into v_request;
  return jsonb_build_object('customerId',v_request.customer_id,'storeAccountId',v_request.store_account_id,'expiresAt',v_request.expires_at);
end $$;
commit;
