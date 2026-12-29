-- DRAFT ONLY. S3 catalog-level price visibility. Operating application requires separate approval.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '20s';

do $$ begin
  if to_regclass('public.margin_templates') is null or to_regclass('public.normalized_customers') is null then
    raise exception 's3_catalog_price_visibility_dependencies_required';
  end if;
  if exists(select 1 from information_schema.columns where table_schema='public' and table_name='margin_templates' and column_name='hide_prices') then
    raise exception 's3_catalog_price_visibility_already_applied';
  end if;
end $$;

alter table public.margin_templates add column hide_prices boolean not null default false;

create function public.catalog_price_visible_v1(p_company uuid,p_customer uuid) returns boolean
language sql stable security invoker set search_path=public,pg_temp as $$
  select coalesce((
    select not m.hide_prices
      from public.normalized_customers c
      left join public.margin_templates m
        on m.company_id=c.company_id and m.id=c.margin_template_id and m.archived_at is null
     where c.company_id=p_company and c.id=p_customer
  ),true)
$$;
revoke all on function public.catalog_price_visible_v1(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.catalog_price_visible_v1(uuid,uuid) to service_role;
notify pgrst,'reload schema';
commit;
