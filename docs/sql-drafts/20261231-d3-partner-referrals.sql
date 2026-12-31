-- 관제탑 검토(12/31): D1 적용 완료 뒤 적용. 운영 롤백 시험 후 대표 승인. No backfill or seed.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
create table public.partner_referrals (
  id uuid primary key default gen_random_uuid(),
  store_key text not null check (store_key ~ '^[0-9a-f]{64}$'),
  store_name text not null check (length(btrim(store_name)) between 1 and 80),
  contact_phone text,
  source_company_id uuid not null references public.companies(id),
  target_company_id uuid not null references public.companies(id),
  membership_id uuid not null references public.partner_memberships(id),
  category text not null,
  region text not null check (region ~ '^[가-힣]+(특별시|광역시|특별자치시|도|특별자치도) [가-힣]+[시군구]$'),
  consent_at timestamptz not null default now(),
  consent_policy_version text not null check (consent_policy_version = 'partner-v1'),
  status text not null default 'sent'
    check (status in ('sent','accepted','rejected','contacted','quoted','first_trade','closed')),
  due_at timestamptz not null default now() + interval '1 day',
  assignee uuid,
  idempotency_key uuid not null,
  relationship_ended_at timestamptz,
  end_reason text check (end_reason in ('store_closed','contract_ended','manual')),
  refused_at timestamptz,
  updated_at timestamptz not null default clock_timestamp(),
  check (source_company_id <> target_company_id),
  check ((status = 'closed') = (relationship_ended_at is not null)),
  check ((status = 'closed') = (end_reason is not null)),
  check (refused_at is null or status='closed'),
  check (case when status in ('closed','rejected') then contact_phone is null
              else contact_phone is not null and length(contact_phone) between 1 and 20 end),
  unique (store_key,target_company_id,idempotency_key)
);
-- A refusal continues to occupy this slot after closure, across QR sources and categories.
create unique index partner_referral_open on public.partner_referrals(store_key,target_company_id)
  where status not in ('closed','rejected') or refused_at is not null;
create index partner_referral_inbox on public.partner_referrals(target_company_id,due_at,id);
alter table public.partner_referrals enable row level security;
revoke all on public.partner_referrals from public,anon,authenticated,service_role;
grant select on public.partner_referrals to service_role;

create function public.request_partner_referral(
  p_source uuid, p_target uuid, p_membership uuid, p_region text, p_store_key text,
  p_store_name text, p_phone text, p_consent boolean, p_policy text, p_key uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
  chosen public.partner_memberships%rowtype;
  created uuid;
begin
  if p_consent is not true or p_policy is distinct from 'partner-v1' or p_source=p_target
    or p_region !~ '^[가-힣]+(특별시|광역시|특별자치시|도|특별자치도) [가-힣]+[시군구]$' or p_region is null then return null; end if;

  select * into chosen from public.partner_memberships
  where id=p_membership and company_id=p_target and status='active'
    and starts_on<=today and (ends_on is null or ends_on>=today)
    and (region=p_region or (category='ads' and region='*')) for share;
  if not found then return null; end if;
  perform 1 from public.partner_memberships
    where company_id=p_source and status='active' and region=p_region and category<>chosen.category
      and starts_on<=today and (ends_on is null or ends_on>=today) for share;
  if not found then return null; end if;

  -- Limit repeated public requests without disclosing accepted or refused contacts.
  perform pg_advisory_xact_lock(hashtextextended('partner:' || p_store_key, 0));
  if (select count(*) from public.partner_referrals
      where store_key=p_store_key and consent_at>=now()-interval '1 day')>=12 then return null; end if;

  insert into public.partner_referrals (store_key,store_name,contact_phone,source_company_id,
    target_company_id,membership_id,category,region,consent_policy_version,idempotency_key)
  values (p_store_key,p_store_name,p_phone,p_source,p_target,p_membership,chosen.category,p_region,p_policy,p_key)
  on conflict do nothing returning id into created;
  return created;
end $$;

-- Assign to the authenticated recipient only. A stale action cannot reopen a terminal row.
create function public.update_partner_referral(
  p_company uuid, p_id uuid, p_actor uuid, p_version timestamptz,
  p_action text, p_due timestamptz, p_reason text
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.company_members where company_id=p_company and user_id=p_actor and status='active' for share;
  if not found then return false; end if;
  update public.partner_referrals set
    status=case when p_action in ('assign','schedule') then status
                when p_action='refuse' then 'closed' else p_action end,
    assignee=case when p_action in ('accepted','assign') then p_actor else assignee end,
    due_at=case when p_action='schedule' then p_due else due_at end,
    contact_phone=case when p_action in ('closed','refuse','rejected') then null else contact_phone end,
    relationship_ended_at=case when p_action in ('closed','refuse') then now() end,
    end_reason=case when p_action='refuse' then 'manual' when p_action='closed' then p_reason end,
    refused_at=case when p_action='refuse' then now() end,
    updated_at=clock_timestamp()
  where id=p_id and target_company_id=p_company and updated_at=p_version
    and status not in ('rejected','closed') and refused_at is null
    and case p_action
      when 'accepted' then status='sent'
      when 'rejected' then status='sent'
      when 'assign' then true
      when 'schedule' then p_due>now()
      when 'contacted' then status='accepted'
      when 'quoted' then status='contacted'
      when 'first_trade' then status in ('contacted','quoted')
      when 'closed' then p_reason in ('store_closed','contract_ended','manual')
      when 'refuse' then true
      else false end;
  return found;
end $$;
revoke all on function public.request_partner_referral(uuid,uuid,uuid,text,text,text,text,boolean,text,uuid),
  public.update_partner_referral(uuid,uuid,uuid,timestamptz,text,timestamptz,text) from public,anon,authenticated;
grant execute on function public.request_partner_referral(uuid,uuid,uuid,text,text,text,text,boolean,text,uuid),
  public.update_partner_referral(uuid,uuid,uuid,timestamptz,text,timestamptz,text) to service_role;
insert into public.admin_audit_logs (action, target_type, target_id, metadata)
values ('db_migration_applied', 'table', null, jsonb_build_object('file', '20261231-d3-partner-referrals.sql', 'tables', jsonb_build_array('partner_referrals'), 'functions', jsonb_build_array('request_partner_referral','update_partner_referral')));
commit;
