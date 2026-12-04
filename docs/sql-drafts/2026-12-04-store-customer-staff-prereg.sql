-- DRAFT ONLY. Operational DB application requires separate approval.
-- Company-scoped staff preregistration. Kakao phone and one-time link must both match.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

create table public.store_customer_staff_invites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  customer_id uuid not null,
  prepared_by_company_member_id uuid not null,
  display_name text not null check (length(btrim(display_name)) between 1 and 100),
  phone text not null check (phone ~ '^010[0-9]{8}$'),
  invite_token_hash text not null unique check (invite_token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  consumed_by_auth_user_id uuid references public.app_users(id) on delete restrict,
  cancelled_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (company_id, customer_id) references public.normalized_customers(company_id, id) on delete restrict,
  foreign key (company_id, prepared_by_company_member_id) references public.company_members(company_id, id) on delete restrict,
  check (num_nonnulls(consumed_at, cancelled_at) <= 1),
  check ((consumed_at is null) = (consumed_by_auth_user_id is null))
);
create index store_customer_staff_invites_customer_idx
  on public.store_customer_staff_invites(company_id, customer_id, created_at desc);
alter table public.store_customer_staff_invites enable row level security;
revoke all on public.store_customer_staff_invites from public, anon, authenticated;
grant select, insert, update on public.store_customer_staff_invites to service_role;

create function public.accept_store_customer_staff_invite_v1(
  p_invite_token_hash text, p_auth_user_id uuid, p_kakao_phone text
) returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare invitation public.store_customer_staff_invites%rowtype;
  account public.store_accounts%rowtype;
  member public.store_account_members%rowtype;
  joined boolean := false;
begin
  if p_invite_token_hash is null or p_invite_token_hash !~ '^[0-9a-f]{64}$'
    or p_kakao_phone is null or p_kakao_phone !~ '^010[0-9]{8}$' then
    raise exception 'store_customer_staff_invitation_invalid';
  end if;
  select * into invitation from public.store_customer_staff_invites
    where invite_token_hash = p_invite_token_hash for update;
  if not found or invitation.consumed_at is not null or invitation.cancelled_at is not null
    or invitation.expires_at <= clock_timestamp() or invitation.phone <> p_kakao_phone then
    raise exception 'store_customer_staff_invitation_invalid';
  end if;
  perform 1 from public.app_users where id = p_auth_user_id and status = 'active'
    and kakao_user_id is not null for share;
  if not found then raise exception 'store_customer_staff_user_invalid'; end if;
  select * into account from public.store_accounts
    where company_id = invitation.company_id and customer_id = invitation.customer_id
      and status = 'active' and business_status in ('active', 'registration_pending') for update;
  if not found then raise exception 'store_customer_staff_owner_required'; end if;
  select * into member from public.store_account_members
    where company_id = account.company_id and store_account_id = account.id
      and auth_user_id = p_auth_user_id order by joined_at desc nulls last limit 1 for update;
  if found then
    if member.role <> 'staff' then raise exception 'store_customer_staff_role_conflict'; end if;
    if member.status <> 'active' then
      update public.store_account_members set status = 'active', removed_at = null,
        removed_by_member_id = null, invite_token_hash = null, invited_at = null,
        joined_at = clock_timestamp()
        where id = member.id;
      joined := true;
    end if;
  else
    insert into public.store_account_members(company_id, store_account_id, auth_user_id, role, status, joined_at)
      values(account.company_id, account.id, p_auth_user_id, 'staff', 'active', clock_timestamp())
      returning * into member;
    joined := true;
  end if;
  if joined then
    insert into public.store_account_member_events(company_id, store_account_id, member_id, event_type, actor_user_key)
      values(account.company_id, account.id, member.id, 'join', 'customer-staff-invite:' || invitation.id);
  end if;
  update public.store_customer_staff_invites
    set consumed_at = clock_timestamp(), consumed_by_auth_user_id = p_auth_user_id
    where id = invitation.id;
  return jsonb_build_object('companyId', account.company_id, 'storeAccountId', account.id, 'role', 'staff');
end $$;
revoke all on function public.accept_store_customer_staff_invite_v1(text, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.accept_store_customer_staff_invite_v1(text, uuid, text) to service_role;
notify pgrst, 'reload schema';
commit;
