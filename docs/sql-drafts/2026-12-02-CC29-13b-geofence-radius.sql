-- CC29-13b②-c: company-wide field verification radius. Draft only; production application needs explicit approval.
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
