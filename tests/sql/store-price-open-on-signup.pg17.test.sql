\set ON_ERROR_STOP on
do $$ begin if current_setting('server_version_num')::int / 10000 <> 17 then raise exception 'pg17_required'; end if; end $$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end $$;
create table public.companies(id uuid primary key, name text);
create table public.store_accounts(id uuid primary key, company_id uuid references public.companies(id), status text, business_status text, price_visibility_status text);
create table public.admin_audit_logs(id bigserial primary key, action text, target_type text, target_id uuid, metadata jsonb);
insert into public.companies values ('04ebb7bb-8da0-4723-8211-f2a947939344','JS'),('b880a864-621f-4b9c-8b1d-5dab71cae51b','JG'),('00000000-0000-0000-0000-0000000000c1','OTHER');
insert into public.store_accounts values
  ('00000000-0000-0000-0000-0000000000a1','04ebb7bb-8da0-4723-8211-f2a947939344','active','registration_pending','pending'),
  ('00000000-0000-0000-0000-0000000000a2','04ebb7bb-8da0-4723-8211-f2a947939344','closed','registration_pending','pending'),
  ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000c1','active','registration_pending','pending'),
  ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000c1','active','active','confirmed');
\ir ../../docs/sql-drafts/20270101-store-price-open-on-signup.sql
do $$ begin
  if not public.store_price_visible_v1('04ebb7bb-8da0-4723-8211-f2a947939344','00000000-0000-0000-0000-0000000000a1') then raise exception 'pilot pending store not visible'; end if;
  if public.store_price_visible_v1('04ebb7bb-8da0-4723-8211-f2a947939344','00000000-0000-0000-0000-0000000000a2') then raise exception 'closed store visible'; end if;
  if public.store_price_visible_v1('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000b1') then raise exception 'other company pending visible'; end if;
  if not public.store_price_visible_v1('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000b2') then raise exception 'confirmed store lost'; end if;
  if public.store_price_visible_v1('b880a864-621f-4b9c-8b1d-5dab71cae51b','00000000-0000-0000-0000-0000000000a1') then raise exception 'cross-company visible'; end if;
  if has_function_privilege('anon','public.store_price_visible_v1(uuid,uuid)','execute') then raise exception 'anon exec'; end if;
  if (select count(*) from public.admin_audit_logs where action='store_price_open_on_signup_enabled') <> 1 then raise exception 'audit missing'; end if;
end $$;
\ir ../../docs/sql-drafts/20270101-store-price-open-on-signup.down.sql
do $$ begin
  if public.store_price_visible_v1('04ebb7bb-8da0-4723-8211-f2a947939344','00000000-0000-0000-0000-0000000000a1') then raise exception 'down did not restore'; end if;
  if to_regclass('public.company_store_price_policy') is not null then raise exception 'table left'; end if;
end $$;
select 'store-price-open-on-signup ok';
