-- Empty synthetic PG17 database only
create role anon;
create role authenticated;
create role service_role;
create table public.store_accounts(company_id uuid,id uuid,status text,business_status text,primary key(company_id,id));
create table public.store_account_members(company_id uuid,store_account_id uuid,auth_user_id uuid,role text,status text);
\ir 20261230-ops-44-store-owner-alerts.sql
do $$
declare c uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  prefs jsonb:='{"received":true,"cutoff":false,"departed":true}';
begin
  insert into public.store_accounts values(c,s,'active','active');
  insert into public.store_account_members values (c,s,a,'owner','active'),(c,s,b,'staff','active');
  assert not has_function_privilege('authenticated','public.store_owner_alert_settings_v1(uuid,uuid,uuid,jsonb)','execute');
  assert public.store_owner_alert_settings_v1(c,s,b,prefs) is null;
  assert public.store_owner_alert_settings_v1(gen_random_uuid(),s,a,prefs) is null;
  assert public.store_owner_alert_settings_v1(c,s,a,null) = '{"received":false,"cutoff":false,"departed":false}'::jsonb;
  assert not exists(select from public.store_owner_alert_settings);
  assert public.store_owner_alert_settings_v1(c,s,a,prefs) = prefs;
  assert public.store_owner_alert_settings_v1(c,s,a,null) = prefs;
  assert public.store_owner_alert_settings_v1(c,s,a,prefs||'{"received":false}') = (prefs||'{"received":false}');
  update public.store_account_members set status='inactive';
  assert public.store_owner_alert_settings_v1(c,s,a,null) is null;
end $$;
\ir 20261230-ops-44-store-owner-alerts.down.sql
