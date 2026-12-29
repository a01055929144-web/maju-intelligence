-- CX-F2 draft only. Do not apply to production without representative approval.
begin;

do $$ begin
  if to_regclass('public.admin_audit_logs') is null then
    raise exception 'store_inquiries_admin_audit_logs_required';
  end if;
end $$;

create table public.store_inquiries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  source_code text,
  store_name text not null,
  phone text not null,
  phone_hash text not null,
  device_hash text not null,
  preferred_time text check (preferred_time in ('morning','break','evening','anytime')),
  interest text,
  consent_at timestamptz not null,
  status text not null default 'new' check (status in ('new','contacted','closed')),
  created_at timestamptz not null default clock_timestamp(),
  constraint store_inquiries_store_name check (char_length(store_name) between 1 and 80),
  constraint store_inquiries_phone check (phone ~ '^01[016789][0-9]{7,8}$'),
  constraint store_inquiries_hashes check (phone_hash ~ '^[0-9a-f]{64}$' and device_hash ~ '^[0-9a-f]{64}$'),
  constraint store_inquiries_source check (source_code is null or char_length(source_code) between 1 and 100),
  constraint store_inquiries_interest check (interest is null or char_length(interest) between 1 and 200)
);

create index store_inquiries_company_created_idx on public.store_inquiries(company_id, created_at desc);
create index store_inquiries_phone_limit_idx on public.store_inquiries(company_id, phone_hash, created_at desc);
create index store_inquiries_device_limit_idx on public.store_inquiries(company_id, device_hash, created_at desc);

alter table public.store_inquiries enable row level security;
revoke all on public.store_inquiries from public, anon, authenticated;
grant select, insert, update on public.store_inquiries to service_role;

create or replace function public.create_store_inquiry_v1(
  p_company uuid, p_source_code text, p_store_name text, p_phone text, p_phone_hash text,
  p_device_hash text, p_preferred_time text, p_interest text, p_consent boolean
) returns table(id uuid)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_consent is distinct from true then raise exception 'store_inquiry_consent_required' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_company::text || ':phone:' || p_phone_hash, 0));
  perform pg_advisory_xact_lock(hashtextextended(p_company::text || ':device:' || p_device_hash, 0));
  if exists (
    select 1 from public.store_inquiries i where i.company_id=p_company
      and i.created_at >= clock_timestamp() - interval '30 minutes'
      and (i.phone_hash=p_phone_hash or i.device_hash=p_device_hash)
  ) or (select count(*) from public.store_inquiries i where i.company_id=p_company
      and i.created_at >= clock_timestamp() - interval '24 hours'
      and (i.phone_hash=p_phone_hash or i.device_hash=p_device_hash)) >= 3
  then raise exception 'store_inquiry_rate_limited' using errcode='P0001'; end if;

  return query insert into public.store_inquiries(
    company_id,source_code,store_name,phone,phone_hash,device_hash,preferred_time,interest,consent_at
  ) values (
    p_company,p_source_code,p_store_name,p_phone,p_phone_hash,p_device_hash,p_preferred_time,p_interest,clock_timestamp()
  ) returning store_inquiries.id;
end $$;

revoke all on function public.create_store_inquiry_v1(uuid,text,text,text,text,text,text,text,boolean) from public, anon, authenticated;
grant execute on function public.create_store_inquiry_v1(uuid,text,text,text,text,text,text,text,boolean) to service_role;

create or replace function public.update_store_inquiry_status_v1(
  p_company uuid, p_inquiry uuid, p_status text, p_actor_user uuid, p_actor_name text
) returns table(status text)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_before text;
begin
  if p_status not in ('contacted','closed') or nullif(btrim(p_actor_name),'') is null then
    raise exception 'store_inquiry_status_invalid' using errcode='22023';
  end if;
  select i.status into v_before from public.store_inquiries i
    where i.company_id=p_company and i.id=p_inquiry for update;
  if not found then return; end if;

  update public.store_inquiries i set status=p_status
    where i.company_id=p_company and i.id=p_inquiry and i.status is distinct from p_status;
  insert into public.admin_audit_logs(actor_user_id,company_id,action,target_type,target_id,metadata)
  values(
    case when exists(select 1 from public.app_users where id=p_actor_user) then p_actor_user else null end,
    p_company,'store_inquiry_status_changed','store_inquiry',p_inquiry,
    jsonb_build_object('actorName',left(btrim(p_actor_name),100),'beforeStatus',v_before,'afterStatus',p_status,'changed',v_before is distinct from p_status)
  );
  return query select p_status;
end $$;

revoke all on function public.update_store_inquiry_status_v1(uuid,uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.update_store_inquiry_status_v1(uuid,uuid,text,uuid,text) to service_role;

commit;
