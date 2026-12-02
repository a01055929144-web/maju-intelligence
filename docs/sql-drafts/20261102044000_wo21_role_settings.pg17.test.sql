\set ON_ERROR_STOP on

create extension if not exists pgcrypto;
create extension if not exists dblink;
create schema if not exists auth;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;

drop table if exists public.admin_audit_logs cascade;
drop table if exists public.staff_invitations cascade;
drop table if exists public.company_members cascade;
drop table if exists public.app_users cascade;
drop table if exists public.companies cascade;

create table public.companies (id uuid primary key, name text not null);
create table public.app_users (id uuid primary key, name text not null);
create table public.company_members (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id), user_id uuid not null references public.app_users(id),
  role text not null, permission_role text, duties text[] not null default '{}', status text not null default 'active', updated_at timestamptz default now(), unique(company_id,user_id)
);
create table public.staff_invitations (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id), accepted_by uuid references public.app_users(id),
  role text not null, permission_role text, duties text[] not null default '{}'
);
create table public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(), actor_user_id uuid, company_id uuid, action text, target_type text, target_id uuid, metadata jsonb, created_at timestamptz default now()
);

\ir 20261102044000_wo21_role_settings.sql

begin;
insert into public.companies(id,name) values
 ('10000000-0000-4000-8000-000000000001','테스트 회사'),
 ('10000000-0000-4000-8000-000000000002','다른 테스트 회사');
insert into public.app_users(id,name) values
 ('20000000-0000-4000-8000-000000000001','대표'),
 ('20000000-0000-4000-8000-000000000002','영업'),
 ('20000000-0000-4000-8000-000000000003','배송'),
 ('20000000-0000-4000-8000-000000000004','비활성'),
 ('20000000-0000-4000-8000-000000000005','타사 대표'),
 ('20000000-0000-4000-8000-000000000006','미가입');
insert into public.company_members(company_id,user_id,role,permission_role,duties) values
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','owner','owner',array['sales','delivery']),
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','sales','staff',array['sales']),
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000003','driver','staff',array['delivery']),
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000004','owner','owner','{}'),
 ('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000005','owner','owner',array['sales','delivery']);
update public.company_members set status='inactive' where user_id='20000000-0000-4000-8000-000000000004';

select public.apply_role_settings_batch_v1(
 '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
 array['20000000-0000-4000-8000-000000000002'::uuid,'20000000-0000-4000-8000-000000000003'::uuid],
 'accounting','{"export_data":false}'::jsonb
);

do $$
declare v_actor uuid;
begin
  if (select count(*) from public.company_members where permission_group_key='accounting' and permission_overrides='{"export_data":false}'::jsonb) <> 2 then
    raise exception 'batch_not_applied';
  end if;
  if (select count(*) from public.admin_audit_logs where action='role_settings_batch_applied') <> 2 then raise exception 'audit_missing'; end if;
  begin
    perform public.apply_role_settings_batch_v1(
      '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
      array['20000000-0000-4000-8000-000000000001'::uuid,'20000000-0000-4000-8000-000000000002'::uuid], 'manager','{}'::jsonb
    );
    raise exception 'owner_mixed_batch_accepted';
  exception when others then
    if sqlerrm = 'owner_mixed_batch_accepted' then raise; end if;
  end;

  foreach v_actor in array array[
    '20000000-0000-4000-8000-000000000004'::uuid,
    '20000000-0000-4000-8000-000000000005'::uuid,
    '20000000-0000-4000-8000-000000000006'::uuid
  ] loop
    begin
      perform public.apply_role_settings_batch_v1(
        '10000000-0000-4000-8000-000000000001', v_actor,
        array['20000000-0000-4000-8000-000000000002'::uuid], 'sales', '{}'::jsonb
      );
      raise exception 'invalid_actor_accepted';
    exception when others then
      if sqlerrm <> 'actor_not_active_company_member' then raise; end if;
    end;
  end loop;
  if (select count(*) from public.admin_audit_logs where action='role_settings_batch_applied') <> 2
    or (select permission_group_key from public.company_members where user_id='20000000-0000-4000-8000-000000000002') <> 'accounting'
  then raise exception 'invalid_actor_changed_state'; end if;
end $$;

commit;

-- 설정·권한·감사 증거가 있으면 down은 거부하고 스키마와 증거를 그대로 둔다.
\set ON_ERROR_STOP off
\ir 20261102044000_wo21_role_settings.down.sql
\set ON_ERROR_STOP on
do $$ begin
  if to_regprocedure('public.apply_role_settings_batch_v1(uuid,uuid,uuid[],text,jsonb)') is null
    or (select count(*) from public.admin_audit_logs where action='role_settings_batch_applied') <> 2
  then raise exception 'wo21_down_destroyed_evidence'; end if;
end $$;

-- 역할 설정을 비워도 감사 증거만 남아 있으면 down은 별도로 거부한다.
delete from public.role_permissions;
update public.company_members set permission_group_key=null, permission_overrides='{}'::jsonb;
\set ON_ERROR_STOP off
\ir 20261102044000_wo21_role_settings.down.sql
\set ON_ERROR_STOP on
do $$ begin
  if to_regprocedure('public.apply_role_settings_batch_v1(uuid,uuid,uuid[],text,jsonb)') is null
    or (select count(*) from public.admin_audit_logs where action='role_settings_batch_applied') <> 2
  then raise exception 'wo21_down_destroyed_audit_only_evidence'; end if;
end $$;

-- 마지막 대표 행을 다른 연결이 바꾸는 동안 down은 선행 잠금을 얻지 못해 실패하고 변경을 잃지 않는다.
do $block$ begin
  perform dblink_connect('wo21_owner', 'dbname=' || current_database());
  perform dblink_exec('wo21_owner', 'begin');
  perform dblink_exec('wo21_owner', $sql$update public.company_members set updated_at = '2099-01-01 00:00:00+00'
    where company_id='10000000-0000-4000-8000-000000000001' and user_id='20000000-0000-4000-8000-000000000001'$sql$);
end $block$;
set lock_timeout = '200ms';
\set ON_ERROR_STOP off
\ir 20261102044000_wo21_role_settings.down.sql
\set ON_ERROR_STOP on
reset lock_timeout;
do $$ begin
  if to_regprocedure('public.apply_role_settings_batch_v1(uuid,uuid,uuid[],text,jsonb)') is null
    then raise exception 'wo21_down_destroyed_during_owner_change'; end if;
  perform dblink_exec('wo21_owner', 'commit');
  perform dblink_disconnect('wo21_owner');
  if (select updated_at from public.company_members
      where company_id='10000000-0000-4000-8000-000000000001' and user_id='20000000-0000-4000-8000-000000000001')
      <> '2099-01-01 00:00:00+00'::timestamptz
  then raise exception 'wo21_concurrent_owner_change_lost'; end if;
end $$;

-- 증거가 전혀 없는 빈 적용만 안전하게 제거한다.
delete from public.admin_audit_logs where action='role_settings_batch_applied';
\ir 20261102044000_wo21_role_settings.down.sql
do $$ begin
  if to_regprocedure('public.apply_role_settings_batch_v1(uuid,uuid,uuid[],text,jsonb)') is not null
    or to_regclass('public.role_permissions') is not null
    or exists(select 1 from information_schema.columns where table_schema='public' and table_name='company_members' and column_name='permission_group_key')
  then raise exception 'wo21_empty_down_incomplete'; end if;
end $$;

drop table public.admin_audit_logs, public.staff_invitations, public.company_members, public.app_users, public.companies cascade;
