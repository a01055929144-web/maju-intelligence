\set ON_ERROR_STOP on
do $$ begin
  if current_database() <> 'cc29_10_test' or current_setting('server_version_num')::int / 10000 <> 17 then
    raise exception 'cc29_10_disposable_pg17_required';
  end if;
end $$;

create role anon;
create role authenticated;
create role service_role;
create table public.companies (id uuid primary key);
create table public.store_accounts (
  id uuid primary key, company_id uuid not null references public.companies(id), unique (company_id, id)
);
create table public.store_account_members (
  id uuid primary key, company_id uuid not null, store_account_id uuid not null,
  unique (company_id, store_account_id, id),
  foreign key (company_id, store_account_id) references public.store_accounts(company_id, id)
);
create table public.store_orders (
  id uuid primary key, company_id uuid not null references public.companies(id), unique (company_id, id)
);

insert into public.companies values
  ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002');
insert into public.store_accounts values
  ('30000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002');
insert into public.store_account_members values
  ('50000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002');
insert into public.store_orders values
  ('70000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001'),
  ('70000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002');

\ir 2026-12-02-CC29-10-store-auto-order.sql

do $$
declare
  c constant uuid := '00000000-0000-4000-8000-000000000001';
  a constant uuid := '30000000-0000-4000-8000-000000000001';
  m constant uuid := '50000000-0000-4000-8000-000000000001';
  d constant date := date '2026-12-03';
begin
  insert into public.store_auto_order_settings(company_id, store_account_id, updated_by_member_id) values (c, a, m);
  if (select enabled or run_at is not null from public.store_auto_order_settings where company_id = c and store_account_id = a) then
    raise exception 'cc29_10_default_not_off';
  end if;

  insert into public.store_auto_order_executions(company_id, store_account_id, delivery_date, idempotency_key, status, order_id)
    values (c, a, d, 'auto:' || a::text || ':' || d::text, 'submitted', '70000000-0000-4000-8000-000000000001');
  begin
    insert into public.store_auto_order_executions(company_id, store_account_id, delivery_date, idempotency_key, status, order_id)
      values (c, a, d, 'auto:' || a::text || ':' || d::text, 'submitted', '70000000-0000-4000-8000-000000000001');
    raise exception 'cc29_10_replay_allowed';
  exception when unique_violation then null; end;
  begin
    insert into public.store_auto_order_executions(company_id, store_account_id, delivery_date, idempotency_key, status)
      values (c, a, d + 1, 'wrong-key', 'skipped');
    raise exception 'cc29_10_bad_key_allowed';
  exception when check_violation then null; end;
  begin
    update public.store_auto_order_settings
      set updated_by_member_id = '50000000-0000-4000-8000-000000000002'
      where company_id = c and store_account_id = a;
    raise exception 'cc29_10_cross_company_member_allowed';
  exception when foreign_key_violation then null; end;
  begin
    insert into public.store_auto_order_executions(company_id, store_account_id, delivery_date, idempotency_key, status)
      values (c, a, d + 2, 'auto:' || a::text || ':' || (d + 2)::text, 'submitted');
    raise exception 'cc29_10_submitted_without_order_allowed';
  exception when check_violation then null; end;
  begin
    insert into public.store_auto_order_executions(company_id, store_account_id, delivery_date, idempotency_key, status, order_id)
      values (c, a, d + 3, 'auto:' || a::text || ':' || (d + 3)::text, 'submitted', '70000000-0000-4000-8000-000000000002');
    raise exception 'cc29_10_cross_company_order_allowed';
  exception when foreign_key_violation then null; end;
  begin
    insert into public.store_auto_order_executions(company_id, store_account_id, delivery_date, idempotency_key, status, order_id)
      values (c, a, d + 4, 'auto:' || a::text || ':' || (d + 4)::text, 'submitted', '70000000-0000-4000-8000-000000000099');
    raise exception 'cc29_10_missing_order_allowed';
  exception when foreign_key_violation then null; end;
end $$;

do $$ begin
  if has_table_privilege('anon', 'public.store_auto_order_settings', 'select')
    or has_table_privilege('authenticated', 'public.store_auto_order_executions', 'insert')
    or not has_table_privilege('service_role', 'public.store_auto_order_settings', 'select')
    or not (select relrowsecurity from pg_class where oid = 'public.store_auto_order_executions'::regclass) then
    raise exception 'cc29_10_privileges';
  end if;
end $$;

\set ON_ERROR_STOP off
\ir 2026-12-02-CC29-10-store-auto-order.down.sql
\set ON_ERROR_STOP on
rollback;
do $$ begin
  if to_regclass('public.store_auto_order_settings') is null or to_regclass('public.store_auto_order_executions') is null then
    raise exception 'cc29_10_live_down_was_not_refused';
  end if;
end $$;
truncate public.store_auto_order_executions, public.store_auto_order_settings;

-- A concurrent writer holds the settings table; down must fail fast and preserve the committed row.
create extension if not exists dblink;
select dblink_connect('cc29_10_writer', 'dbname=cc29_10_test user=postgres');
select dblink_exec('cc29_10_writer', 'begin');
select dblink_exec('cc29_10_writer', $$
  insert into public.store_auto_order_settings(company_id, store_account_id, updated_by_member_id)
  values ('00000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001')
$$);
\set ON_ERROR_STOP off
\ir 2026-12-02-CC29-10-store-auto-order.down.sql
\set ON_ERROR_STOP on
rollback;
select dblink_exec('cc29_10_writer', 'commit');
do $$ begin
  if (select count(*) from public.store_auto_order_settings) <> 1 then
    raise exception 'cc29_10_concurrent_writer_lost';
  end if;
end $$;
select dblink_disconnect('cc29_10_writer');
truncate public.store_auto_order_settings;

\ir 2026-12-02-CC29-10-store-auto-order.down.sql
do $$ begin
  if to_regclass('public.store_auto_order_settings') is not null or to_regclass('public.store_auto_order_executions') is not null then
    raise exception 'cc29_10_down_incomplete';
  end if;
end $$;
select 'cc29_10_store_auto_order_pg17_pass';
