-- Draft only. Preferences belong to an individual owner within a single company/store.
create table public.store_owner_alert_settings (
  company_id uuid not null,
  store_account_id uuid not null,
  auth_user_id uuid not null,
  received boolean not null,
  cutoff boolean not null,
  departed boolean not null,
  primary key (company_id,store_account_id,auth_user_id),
  foreign key (company_id,store_account_id) references public.store_accounts(company_id,id) on delete cascade
);
alter table public.store_owner_alert_settings enable row level security;
revoke all on public.store_owner_alert_settings from public, anon, authenticated;

create function public.store_owner_alert_settings_v1(p_company uuid,p_store uuid,p_actor uuid,p_settings jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  perform 1 from public.store_account_members m join public.store_accounts s
    on s.company_id=m.company_id and s.id=m.store_account_id
    where m.company_id=p_company and m.store_account_id=p_store and m.auth_user_id=p_actor
    and m.status='active' and m.role='owner' and s.status='active' and s.business_status in ('active','registration_pending')
    for share of m,s;
  if not found then return null; end if;

  if p_settings is not null then
    if jsonb_typeof(p_settings->'received') is distinct from 'boolean'
       or jsonb_typeof(p_settings->'cutoff') is distinct from 'boolean'
       or jsonb_typeof(p_settings->'departed') is distinct from 'boolean' then
      raise exception 'invalid alert settings' using errcode='22023';
    end if;
    insert into public.store_owner_alert_settings(company_id,store_account_id,auth_user_id,received,cutoff,departed)
    values(p_company,p_store,p_actor,(p_settings->>'received')::boolean,(p_settings->>'cutoff')::boolean,(p_settings->>'departed')::boolean)
    on conflict(company_id,store_account_id,auth_user_id) do update
    set received=excluded.received,cutoff=excluded.cutoff,departed=excluded.departed;
  end if;
  select jsonb_build_object('received',received,'cutoff',cutoff,'departed',departed) into result
    from public.store_owner_alert_settings
    where company_id=p_company and store_account_id=p_store and auth_user_id=p_actor;
  return coalesce(result,'{"received":false,"cutoff":false,"departed":false}'::jsonb);
end $$;
revoke all on function public.store_owner_alert_settings_v1(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.store_owner_alert_settings_v1(uuid,uuid,uuid,jsonb) to service_role;
