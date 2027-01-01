-- 빈 격리 PG17에서만. POLICY_FIXTURE는 #2842의 기존 표 정의를 주입한다.
do $$ begin if current_setting('server_version_num')::int / 10000 <> 17 then raise exception 'pg17 required'; end if; end $$;
create role anon;
create role authenticated;
create role service_role;
create table public.companies(id uuid primary key);
create table public.app_users(id uuid primary key, role text, status text, must_change_password boolean);
create table public.admin_audit_logs(actor_user_id uuid, company_id uuid, action text, target_type text, target_id uuid, metadata jsonb);
-- POLICY_FIXTURE
insert into public.companies values('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into public.app_users values('00000000-0000-4000-8000-000000000003','maju_super_admin','active',false);
insert into public.company_store_price_policy(company_id,open_on_signup,note) values('00000000-0000-4000-8000-000000000002',true,'fixture');
grant select,update on public.companies,public.app_users to service_role;
grant select,insert,update on public.company_store_price_policy to service_role;
grant insert,select on public.admin_audit_logs to service_role;
\ir ../../docs/sql-drafts/20270101-admin-signup-policy.sql
set role service_role;

do $$
declare
 c uuid := '00000000-0000-4000-8000-000000000001';
 a uuid := '00000000-0000-4000-8000-000000000003';
begin
 if has_function_privilege('authenticated','public.admin_set_signup_price_v1(uuid,uuid,boolean,boolean)','EXECUTE') then raise exception 'public access'; end if;
 if public.admin_set_signup_price_v1(c,a,false,false) or exists(select 1 from public.company_store_price_policy where company_id=c) then raise exception 'default'; end if;
 if not exists(select 1 from public.company_store_price_policy where company_id='00000000-0000-4000-8000-000000000002' and open_on_signup and note='fixture') then raise exception 'existing ON changed'; end if;
 if not public.admin_set_signup_price_v1(c,a,true,false) then raise exception 'enable'; end if;
 if not exists(select 1 from public.admin_audit_logs where actor_user_id=a and company_id=c and target_id=c and metadata='{"before":false,"after":true}'::jsonb) then raise exception 'before-after'; end if;
 begin perform public.admin_set_signup_price_v1(c,a,false,false); raise exception 'stale accepted'; exception when raise_exception then if sqlerrm <> 'signup_policy_stale' then raise; end if; end;
 if public.admin_set_signup_price_v1(c,a,false,true) then raise exception 'disable'; end if;
 if not exists(select 1 from public.admin_audit_logs where actor_user_id=a and company_id=c and target_id=c and metadata='{"before":true,"after":false}'::jsonb) then raise exception 'off audit'; end if;
 if (select count(*) from public.admin_audit_logs)<>2 then raise exception 'audit count'; end if;
end $$;
reset role;
alter table public.admin_audit_logs add constraint synthetic_failure check (false) not valid;
do $$
declare c uuid := '00000000-0000-4000-8000-000000000001'; a uuid := '00000000-0000-4000-8000-000000000003';
begin
 begin perform public.admin_set_signup_price_v1(c,a,true,false); raise exception 'no audit'; exception when check_violation then null; end;
 if (select open_on_signup from public.company_store_price_policy where company_id=c) then raise exception 'partial change'; end if;
 update public.app_users set role='maju_operator' where id=a;
 begin perform public.admin_set_signup_price_v1(c,a,true,false); raise exception 'operator'; exception when insufficient_privilege then null; end;
end $$;
\ir ../../docs/sql-drafts/20270101-admin-signup-policy.down.sql
select 'PG17_OK' where exists(select 1 from public.company_store_price_policy where open_on_signup and note='fixture')
 and to_regprocedure('public.admin_set_signup_price_v1(uuid,uuid,boolean,boolean)') is null;
