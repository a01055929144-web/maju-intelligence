-- Review only. 설정·권한·감사 증거가 없는 빈 적용만 되돌린다.
begin;
set local lock_timeout = '3s';
-- 적용 함수와 같은 첫 잠금(company_members)을 잡아 진행 중인 마지막 대표 변경과 경합하면 파괴하지 않는다.
lock table public.company_members in access exclusive mode;
lock table public.role_permissions in access exclusive mode;
lock table public.admin_audit_logs in access exclusive mode;
do $$ begin
  if exists(select 1 from public.company_members where permission_group_key is not null or permission_overrides <> '{}'::jsonb)
    or exists(select 1 from public.role_permissions)
  then raise exception 'wo21_down_refused_role_settings_exist'; end if;
  if exists(select 1 from public.admin_audit_logs where action = 'role_settings_batch_applied')
  then raise exception 'wo21_down_refused_audit_evidence_exists'; end if;
end $$;
drop trigger if exists companies_seed_role_permissions_v1 on public.companies;
drop function if exists public.apply_role_settings_batch_v1(uuid, uuid, uuid[], text, jsonb);
drop function if exists public.seed_role_permissions_for_company_v1();
drop function if exists public.seed_role_permissions_v1(uuid);
drop table if exists public.role_permissions;
alter table public.company_members
  drop constraint if exists company_members_permission_group_key_check,
  drop constraint if exists company_members_permission_overrides_object_check,
  drop column if exists permission_group_key,
  drop column if exists permission_overrides;
commit;
