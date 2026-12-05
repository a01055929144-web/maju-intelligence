\set ON_ERROR_STOP on
create extension if not exists dblink;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
end $$;
create table public.normalized_customers(company_id uuid not null, id uuid not null, primary key(company_id,id));
create table public.company_members(company_id uuid not null, id uuid not null, primary key(company_id,id));
create table public.app_users(id uuid primary key, status text not null, kakao_user_id text);
create table public.store_accounts(id uuid primary key, company_id uuid not null, customer_id uuid not null,
  status text not null, business_status text not null, unique(company_id,customer_id), unique(company_id,id));
create table public.store_account_members(id uuid primary key default gen_random_uuid(), company_id uuid not null,
  store_account_id uuid not null, auth_user_id uuid, role text not null, status text not null,
  joined_at timestamptz, removed_at timestamptz, removed_by_member_id uuid,
  invite_token_hash text, invited_at timestamptz);
create table public.store_account_member_events(company_id uuid not null, store_account_id uuid not null,
  member_id uuid not null, event_type text not null, actor_user_key text not null);
\ir 2026-12-04-store-customer-staff-prereg.sql

insert into public.normalized_customers values
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002');
insert into public.company_members values
  ('10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000002');
insert into public.app_users values
  ('30000000-0000-4000-8000-000000000001','active','synthetic-kakao-1'),
  ('30000000-0000-4000-8000-000000000002','active','synthetic-kakao-2');
insert into public.store_accounts values
  ('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','active','active'),
  ('40000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','inactive','active');

create function public.cx1870_down_probe() returns void language plpgsql as $$ begin
  lock table public.store_customer_staff_invites in access exclusive mode;
  if exists (select 1 from public.store_customer_staff_invites) then
    raise exception 'store_customer_staff_invites_have_history';
  end if;
end $$;
select dblink_connect('cx1870_writer', format('dbname=%L user=%L', current_database(), current_user));
select dblink_connect('cx1870_down', format('dbname=%L user=%L', current_database(), current_user));
create temporary table cx1870_concurrency(down_pid integer);
insert into cx1870_concurrency select pid from dblink('cx1870_down', 'select pg_backend_pid()') as result(pid integer);
select dblink_exec('cx1870_writer', 'begin');
select dblink_exec('cx1870_writer', $sql$
  insert into public.store_customer_staff_invites(company_id,customer_id,store_account_id,prepared_by_company_member_id,display_name,phone,invite_token_hash,expires_at)
  values('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001',
    '50000000-0000-4000-8000-000000000001','동시 직원','01012345678',repeat('c',64),clock_timestamp()+interval '7 days')$sql$);
select dblink_send_query('cx1870_down', 'select public.cx1870_down_probe()');
do $$ declare down_pid integer; waiting boolean := false; begin
  select cx1870_concurrency.down_pid into down_pid from cx1870_concurrency;
  for attempt in 1..100 loop
    select cardinality(pg_blocking_pids(down_pid)) > 0 into waiting;
    exit when waiting;
    perform pg_sleep(0.02);
  end loop;
  if not waiting then raise exception 'down did not wait for concurrent writer'; end if;
end $$;
select dblink_exec('cx1870_writer', 'commit');
do $$ begin
  perform * from dblink_get_result('cx1870_down', false) as result(value text);
  if position('store_customer_staff_invites_have_history' in dblink_error_message('cx1870_down')) = 0 then
    raise exception 'down did not reject committed concurrent history';
  end if;
end $$;
select dblink_disconnect('cx1870_writer'), dblink_disconnect('cx1870_down');
drop function public.cx1870_down_probe();
do $$ begin
  if not exists(select 1 from public.store_customer_staff_invites where invite_token_hash=repeat('c',64)) then
    raise exception 'concurrent writer was not preserved';
  end if;
end $$;
delete from public.store_customer_staff_invites where invite_token_hash=repeat('c',64);

select public.prepare_store_customer_staff_invite_v1(
  '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
  '50000000-0000-4000-8000-000000000001','합성 직원','01012345678',repeat('a',64),clock_timestamp()+interval '7 days');
select public.prepare_store_customer_staff_invite_v1(
  '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
  '50000000-0000-4000-8000-000000000001','합성 직원 재발급','01012345678',repeat('d',64),clock_timestamp()+interval '7 days');
do $$ begin
  if not exists(select 1 from public.store_customer_staff_invites where invite_token_hash=repeat('a',64) and cancelled_at is not null)
    then raise exception 'older pending invite was not cancelled'; end if;
end $$;

do $$ declare blocked boolean := false; begin
  begin perform public.accept_store_customer_staff_invite_v1(repeat('a',64),'30000000-0000-4000-8000-000000000001','01012345678');
  exception when others then blocked := true; end;
  if not blocked then raise exception 'superseded link was accepted'; end if;
end $$;

do $$ declare blocked boolean := false; begin
  begin perform public.accept_store_customer_staff_invite_v1(repeat('d',64),'30000000-0000-4000-8000-000000000001','01099999999');
  exception when others then blocked := true; end;
  if not blocked then raise exception 'wrong Kakao phone was accepted'; end if;
  if exists(select 1 from public.store_account_members) or exists(select 1 from public.store_customer_staff_invites where consumed_at is not null)
    then raise exception 'wrong phone changed state'; end if;
end $$;

select public.accept_store_customer_staff_invite_v1(repeat('d',64),'30000000-0000-4000-8000-000000000001','01012345678');
do $$ declare blocked boolean := false; begin
  if (select count(*) from public.store_account_members where company_id='10000000-0000-4000-8000-000000000001'
    and store_account_id='40000000-0000-4000-8000-000000000001' and role='staff' and status='active') <> 1
    then raise exception 'staff was not connected to the registered store'; end if;
  if (select count(*) from public.store_account_member_events where event_type='join') <> 1
    then raise exception 'join audit missing'; end if;
  if not exists(select 1 from public.store_customer_staff_invites where invite_token_hash=repeat('d',64)
    and consumed_by_auth_user_id='30000000-0000-4000-8000-000000000001') then raise exception 'invite not consumed'; end if;
  begin perform public.accept_store_customer_staff_invite_v1(repeat('d',64),'30000000-0000-4000-8000-000000000002','01012345678');
  exception when others then blocked := true; end;
  if not blocked then raise exception 'consumed link was reused'; end if;
end $$;

insert into public.store_customer_staff_invites(company_id,customer_id,store_account_id,prepared_by_company_member_id,display_name,phone,invite_token_hash,expires_at)
  values('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002',
    '50000000-0000-4000-8000-000000000002','다른 회사 직원','01012345678',repeat('b',64),clock_timestamp()+interval '7 days');
do $$ declare blocked boolean := false; begin
  begin perform public.accept_store_customer_staff_invite_v1(repeat('b',64),'30000000-0000-4000-8000-000000000002','01012345678');
  exception when others then blocked := true; end;
  if not blocked then raise exception 'unactivated other-company store was accepted'; end if;
end $$;

delete from public.store_account_member_events;
delete from public.store_account_members;
delete from public.store_customer_staff_invites;
\ir 2026-12-04-store-customer-staff-prereg.down.sql
do $$ begin
  if to_regclass('public.store_customer_staff_invites') is not null then raise exception 'down kept invite table'; end if;
  if to_regprocedure('public.prepare_store_customer_staff_invite_v1(uuid,uuid,uuid,text,text,text,timestamptz)') is not null
    or to_regprocedure('public.accept_store_customer_staff_invite_v1(text,uuid,text)') is not null then
    raise exception 'down kept invite functions';
  end if;
end $$;
