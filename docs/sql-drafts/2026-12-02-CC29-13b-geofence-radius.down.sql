-- Safe rollback: do not silently erase a company-specific radius.
begin;
lock table public.companies in share row exclusive mode;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'companies'
      and column_name = 'field_geofence_radius_m'
  ) then
    raise exception 'cc29_13b_geofence_radius_not_applied';
  end if;

  if exists (
    select 1 from public.companies where field_geofence_radius_m <> 500
  ) then
    raise exception 'cc29_13b_geofence_radius_in_use';
  end if;
end $$;

alter table public.companies
  drop constraint if exists companies_field_geofence_radius_m_check,
  drop column field_geofence_radius_m;

commit;
