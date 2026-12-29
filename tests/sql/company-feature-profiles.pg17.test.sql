-- PG17: company_feature_profiles 초안·down 검증. 합성 데이터만.
\set ON_ERROR_STOP 1
do $$ begin if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if; if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if; end $$;
create table public.companies (id uuid primary key);
insert into public.companies values ('00000000-0000-4000-8000-0000000000a1'), ('00000000-0000-4000-8000-0000000000b2'), ('00000000-0000-4000-8000-0000000000c3');
\ir ../../docs/sql-drafts/20261228-company-feature-profiles.sql
\ir ../../docs/sql-drafts/20261228-company-feature-profiles.sql

insert into public.company_feature_profiles(company_id, is_reference) values ('00000000-0000-4000-8000-0000000000a1', true);
insert into public.company_feature_profiles(company_id, groups) values ('00000000-0000-4000-8000-0000000000b2', array['sales','pricing','store','delivery','admin']);

do $$
begin
  -- 기준 회사는 한 곳만
  begin
    insert into public.company_feature_profiles(company_id, is_reference) values ('00000000-0000-4000-8000-0000000000c3', true);
    raise exception 'two references allowed';
  exception when unique_violation then null; end;
  -- 모르는 묶음 거절
  begin
    insert into public.company_feature_profiles(company_id, groups) values ('00000000-0000-4000-8000-0000000000c3', array['everything']);
    raise exception 'unknown group allowed';
  exception when check_violation then null; end;
  -- 돈 묶음은 승인 메모 없이는 거절
  begin
    update public.company_feature_profiles set groups = groups || array['money'] where company_id='00000000-0000-4000-8000-0000000000b2';
    raise exception 'money without note allowed';
  exception when check_violation then null; end;
  -- 기준 회사는 묶음을 갖지 않음
  begin
    update public.company_feature_profiles set groups = array['sales'] where company_id='00000000-0000-4000-8000-0000000000a1';
    raise exception 'reference with groups allowed';
  exception when check_violation then null; end;
end $$;

update public.company_feature_profiles set groups = groups || array['money'], money_approved_note='합성 승인' where company_id='00000000-0000-4000-8000-0000000000b2';
do $$ begin
  if (select relrowsecurity from pg_class where oid='public.company_feature_profiles'::regclass) is not true then raise exception 'rls off'; end if;
  if has_table_privilege('anon','public.company_feature_profiles','select') then raise exception 'anon can read'; end if;
end $$;

delete from public.companies where id='00000000-0000-4000-8000-0000000000b2';
do $$ begin if exists (select 1 from public.company_feature_profiles where company_id='00000000-0000-4000-8000-0000000000b2') then raise exception 'cascade failed'; end if; end $$;

\ir ../../docs/sql-drafts/20261228-company-feature-profiles.down.sql
do $$ begin if to_regclass('public.company_feature_profiles') is not null then raise exception 'down failed'; end if; end $$;
\echo 'company_feature_profiles PG17 OK'
