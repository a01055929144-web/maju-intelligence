-- 12/28 incident: 공개 QR로 가입한 개업 준비 매장(store_accounts)에 store_profile이 없어
--   ① 배송 정보 저장·매장 정보 화면이 "매장 정보를 찾지 못했습니다"로 막히고
--   ② 고객사 [매장 확인](confirm_new_store_account_v1)도 store_profile_not_connected로 막힌다.
-- 해결: 프로필이 없는 매장 계정에 CX-10 백필과 같은 규칙으로 1:1 프로필을 만들어 연결하는 함수 +
--       매장 구성원이 생길 때 자동 호출하는 트리거 + 지금 프로필 없는 계정 백필. 이미 프로필이 있는 계정은 건드리지 않는다.
begin;
set local lock_timeout='3s';
set local statement_timeout='20s';

create or replace function public.ensure_store_account_profile_v1(p_company uuid, p_store_account uuid)
returns uuid language plpgsql set search_path to 'public', 'pg_temp' as $function$
declare a public.store_accounts%rowtype; c public.normalized_customers%rowtype; v_profile uuid;
begin
  select * into a from public.store_accounts where company_id=p_company and id=p_store_account for update;
  if not found then raise exception 'store_account_not_found'; end if;
  if a.store_profile_id is not null then return a.store_profile_id; end if;
  select * into c from public.normalized_customers where company_id=a.company_id and id=a.customer_id;
  insert into public.store_profiles(store_name, business_registration_number, business_status, base_address, address_detail,
      representative_name, access_note, delivery_contact_phone, preferred_delivery_time,
      origin, backfilled_from_store_account_id, terms_version, terms_accepted_at)
    values(left(btrim(coalesce(nullif(btrim(c.customer_name),''),'이름 미등록 매장')),100), a.business_registration_number,
      case when a.business_registration_number is null then 'registration_pending' else a.business_status end,
      left(nullif(btrim(coalesce(c.delivery_base_address, c.address, '')),''),300), left(nullif(btrim(coalesce(c.delivery_address_detail,'')),''),200),
      left(nullif(btrim(coalesce(c.representative_name,'')),''),100), left(nullif(btrim(coalesce(c.access_note,'')),''),500),
      left(nullif(btrim(coalesce(c.delivery_contact_phone, c.phone, '')),''),30), left(nullif(btrim(coalesce(c.preferred_delivery_time,'')),''),100),
      'backfill', a.id, a.terms_version, a.terms_accepted_at)
    returning id into v_profile;
  update public.store_accounts set store_profile_id=v_profile, updated_at=clock_timestamp() where id=a.id;
  insert into public.store_profile_members(store_profile_id, auth_user_id, role, joined_at)
    select v_profile, m.auth_user_id, m.role, coalesce(m.joined_at, clock_timestamp())
    from public.store_account_members m
    where m.company_id=a.company_id and m.store_account_id=a.id and m.status='active' and m.auth_user_id is not null;
  return v_profile;
end $function$;
revoke all on function public.ensure_store_account_profile_v1(uuid,uuid) from public, anon, authenticated;
grant execute on function public.ensure_store_account_profile_v1(uuid,uuid) to service_role;

create or replace function public.ensure_store_account_profile_on_member_v1()
returns trigger language plpgsql set search_path to 'public', 'pg_temp' as $function$
begin
  if new.status='active' and new.auth_user_id is not null and exists(select 1 from public.store_accounts
      where company_id=new.company_id and id=new.store_account_id and store_profile_id is null) then
    perform public.ensure_store_account_profile_v1(new.company_id, new.store_account_id);
  end if;
  return null;
end $function$;
revoke all on function public.ensure_store_account_profile_on_member_v1() from public, anon, authenticated, service_role;

drop trigger if exists ensure_store_account_profile_on_member on public.store_account_members;
create trigger ensure_store_account_profile_on_member after insert or update of status, auth_user_id on public.store_account_members
  for each row execute function public.ensure_store_account_profile_on_member_v1();

-- 지금 프로필 없는 계정(12/28 기준 개업 준비 1건) 백필
select public.ensure_store_account_profile_v1(company_id, id) from public.store_accounts where store_profile_id is null;
do $$ begin
  if exists(select 1 from public.store_accounts where store_profile_id is null) then raise exception 'store_profile_ensure_incomplete'; end if;
end $$;

insert into public.admin_audit_logs(action, target_type, metadata)
values ('db_migration_applied', 'sql_draft', jsonb_build_object('file', 'docs/sql-drafts/20261228-store-account-profile-ensure.sql'));
commit;
