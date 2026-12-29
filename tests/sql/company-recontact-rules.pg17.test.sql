\set ON_ERROR_STOP on

do $$
begin
  if current_database() <> 'company_recontact_rules_test'
    or current_setting('server_version_num')::int / 10000 <> 17 then
    raise exception 'disposable_cxs2_pg17_database_required';
  end if;
end
$$;

create role anon;
create role authenticated;
create role service_role bypassrls;
-- Exercise the revokes even when the platform grants broad default table access.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;

create table public.companies (id uuid primary key);
insert into public.companies values
  ('00000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002');

\ir ../../docs/sql-drafts/20261221-company-recontact-rules.sql

do $$
begin
  assert (select count(*) = 0 from public.company_recontact_rules), 'up must not seed rules';
end
$$;

set role service_role;
insert into public.company_recontact_rules (company_id, result_key, days) values
  ('00000000-0000-4000-8000-000000000001', '단가표 전달', 0),
  ('00000000-0000-4000-8000-000000000001', '부재', 2),
  ('00000000-0000-4000-8000-000000000002', '단가표 전달', 365);

reset role;

create temp table recontact_rules_before_reapply as
  select * from public.company_recontact_rules;

-- Reapply the draft twice to an already configured table.
\ir ../../docs/sql-drafts/20261221-company-recontact-rules.sql
\ir ../../docs/sql-drafts/20261221-company-recontact-rules.sql

do $$
declare
  browser_role text;
begin
  assert (select count(*) = 3 from public.company_recontact_rules);
  assert not exists (
    select * from recontact_rules_before_reapply
    except
    select * from public.company_recontact_rules
  ), 'reapply must preserve every configured value including updated_at';
  assert (select relrowsecurity from pg_class where oid = 'public.company_recontact_rules'::regclass);
  foreach browser_role in array array['anon', 'authenticated'] loop
    assert not has_table_privilege(browser_role, 'public.company_recontact_rules',
      'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER');
  end loop;
  assert not has_table_privilege('service_role', 'public.company_recontact_rules', 'TRUNCATE');
end
$$;

set role service_role;

do $$
declare
  company_a constant uuid := '00000000-0000-4000-8000-000000000001';
  company_b constant uuid := '00000000-0000-4000-8000-000000000002';
  invalid_days integer;
begin
  assert (select days from public.company_recontact_rules where company_id = company_a and result_key = '단가표 전달') = 0;
  assert (select days from public.company_recontact_rules where company_id = company_b and result_key = '단가표 전달') = 365;

  foreach invalid_days in array array[-1, 366] loop
    begin
      update public.company_recontact_rules set days = invalid_days
        where company_id = company_a and result_key = '단가표 전달';
      raise exception 'out_of_range_days_accepted';
    exception when check_violation then null;
    end;
  end loop;

  begin
    insert into public.company_recontact_rules (company_id, result_key, days)
      values (company_a, '단가표 전달', 7);
    raise exception 'duplicate_rule_accepted';
  exception when unique_violation then null;
  end;

  begin
    insert into public.company_recontact_rules (company_id, result_key, days)
      values ('00000000-0000-4000-8000-000000000003', '부재', 2);
    raise exception 'unknown_company_accepted';
  exception when foreign_key_violation then null;
  end;

  begin
    insert into public.company_recontact_rules (company_id, result_key, days)
      values (company_a, ' ', 7);
    raise exception 'blank_result_accepted';
  exception when check_violation then null;
  end;

  insert into public.company_recontact_rules (company_id, result_key, days)
    values (company_a, repeat('가', 64), 7);
  begin
    insert into public.company_recontact_rules (company_id, result_key, days)
      values (company_a, repeat('가', 65), 7);
    raise exception 'oversized_result_accepted';
  exception when check_violation then null;
  end;
  delete from public.company_recontact_rules where company_id = company_a and result_key = repeat('가', 64);

  update public.company_recontact_rules set days = 7, updated_at = clock_timestamp()
    where company_id = company_a and result_key = '단가표 전달';
  delete from public.company_recontact_rules where company_id = company_a and result_key = '부재';
  assert (select days from public.company_recontact_rules where company_id = company_a and result_key = '단가표 전달') = 7;
  assert (select days from public.company_recontact_rules where company_id = company_b and result_key = '단가표 전달') = 365;
  assert not exists (select 1 from public.company_recontact_rules where company_id = company_a and result_key = '부재');
end
$$;
reset role;

-- This down must raise company_recontact_rules_down_has_data and retain both rules.
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/20261221-company-recontact-rules.down.sql
\set ON_ERROR_STOP on
do $$
begin
  assert (select count(*) = 2 from public.company_recontact_rules), 'down must retain data';
end
$$;

delete from public.company_recontact_rules;
\ir ../../docs/sql-drafts/20261221-company-recontact-rules.down.sql
do $$
begin
  assert to_regclass('public.company_recontact_rules') is null;
  assert (select count(*) = 2 from public.companies), 'down must retain companies';
end
$$;

\ir ../../docs/sql-drafts/20261221-company-recontact-rules.sql
do $$
begin
  assert (select count(*) = 0 from public.company_recontact_rules);
end
$$;
select 'company recontact rules PG17 ok' as result;
