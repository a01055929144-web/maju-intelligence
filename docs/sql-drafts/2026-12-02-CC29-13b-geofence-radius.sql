-- CC29-13b②-c: company-wide field verification radius. Draft only; production application needs explicit approval.
begin;
lock table public.companies in share row exclusive mode;

do $$
declare
  existing record;
begin
  select data_type, column_default, is_nullable into existing
  from information_schema.columns
  where table_schema = 'public' and table_name = 'companies'
    and column_name = 'field_geofence_radius_m';

  if found and (
    existing.data_type <> 'integer'
    or existing.is_nullable <> 'NO'
    or coalesce(existing.column_default, '') <> '500'
  ) then
    raise exception 'cc29_13b_existing_radius_contract_mismatch';
  end if;
end $$;

alter table public.companies
  add column if not exists field_geofence_radius_m integer not null default 500;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.companies'::regclass
      and conname = 'companies_field_geofence_radius_m_check'
  ) then
    alter table public.companies
      add constraint companies_field_geofence_radius_m_check
      check (field_geofence_radius_m in (300, 500, 1000));
  end if;
end $$;

comment on column public.companies.field_geofence_radius_m is
  'Allowed distance in metres for delivery and field-record location verification: 300, 500, or 1000.';

commit;
