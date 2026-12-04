\set ON_ERROR_STOP on

do $$
begin
  if current_setting('server_version_num')::integer / 10000 <> 17 then
    raise exception 'cc29_13b_requires_postgres_17';
  end if;
end $$;

create extension if not exists pgcrypto;
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null
);
insert into public.companies(name) values ('synthetic existing company');

\ir ../../docs/sql-drafts/2026-12-02-CC29-13b-geofence-radius.sql

do $$
begin
  if (select field_geofence_radius_m from public.companies limit 1) <> 500 then
    raise exception 'cc29_13b_existing_company_default_failed';
  end if;

  update public.companies set field_geofence_radius_m = 300;
  update public.companies set field_geofence_radius_m = 1000;

  begin
    update public.companies set field_geofence_radius_m = 700;
    raise exception 'cc29_13b_invalid_radius_was_accepted';
  exception when check_violation then
    null;
  end;
end $$;

update public.companies set field_geofence_radius_m = 500;
\ir ../../docs/sql-drafts/2026-12-02-CC29-13b-geofence-radius.down.sql

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'companies'
      and column_name = 'field_geofence_radius_m'
  ) then
    raise exception 'cc29_13b_down_failed';
  end if;
end $$;
