\set ON_ERROR_STOP on
do $$ begin assert current_database()='s15c_synthetic' and current_setting('server_version_num')::int/10000=17; end $$;
\set ON_ERROR_STOP on

do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
end $$;
create table if not exists public.companies(id uuid primary key);
create table public.app_users(id uuid primary key);
create table public.admin_audit_logs(
  id uuid primary key default gen_random_uuid(), actor_user_id uuid references public.app_users(id),
  company_id uuid references public.companies(id), action text not null, target_type text,
  target_id uuid, metadata jsonb not null default '{}', created_at timestamptz not null default now()
);
insert into public.companies(id) values
  ('00000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002');
insert into public.app_users(id) values ('00000000-0000-4000-8000-000000000101');
\ir ../../docs/sql-drafts/2026-12-27-store-inquiries.sql


create function synthetic_request(c uuid, p text default '010-0000-0000') returns uuid language sql as $$
 select id from create_store_inquiry_v1(c,null,'synthetic',p,repeat('a',64),repeat('b',64),null,null,true)
$$;
\ir ../../docs/sql-drafts/20270102-bug1-inquiry.sql
-- parallel fixture
begin;
select id from create_store_inquiry_v1((select min(id::text)::uuid from companies),null,'parallel','01000000001',repeat('c',64),repeat('d',64),null,null,true);
select pg_sleep(0.4);
commit;
-- checks
do $$
declare a uuid:=(select min(id::text)::uuid from companies); b uuid:=(select max(id::text)::uuid from companies);
 first_id uuid:=synthetic_request(a); second_id uuid;
begin
 assert synthetic_request(a,'01000000000')=first_id;
 assert synthetic_request(b)<>first_id;
 update store_inquiries set status='closed',created_at=now()-interval '2 days' where company_id=a;
 second_id:=synthetic_request(a);
 assert second_id<>first_id;
 update store_inquiries set status='contacted' where company_id=a;
 assert synthetic_request(a)=second_id;
 assert (select count(*)=2 from admin_audit_logs where target_id in (first_id,second_id) and action='store_inquiry_repeated');
 begin perform synthetic_request(a,''); assert false; exception when invalid_parameter_value then null; end;
 alter table admin_audit_logs add constraint reject_repeat check(action<>'store_inquiry_repeated') not valid;
 begin perform synthetic_request(a); assert false; exception when check_violation then null; end;
 alter table admin_audit_logs drop constraint reject_repeat;
 update store_inquiries set status='new' where id=first_id;
 assert synthetic_request(a)=second_id;
 assert (select count(*)=4 from store_inquiries);
 assert (select count(*)=1 from store_inquiries where store_name='parallel');
 assert (select count(*)=1 from admin_audit_logs l join store_inquiries i on i.id=l.target_id where i.store_name='parallel');
end $$;
\ir ../../docs/sql-drafts/20270102-bug1-inquiry.down.sql
