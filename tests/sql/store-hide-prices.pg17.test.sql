\set ON_ERROR_STOP on
do $$ begin if current_setting('server_version_num')::int / 10000 <> 17 then raise exception 'pg17_required'; end if; end $$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end $$;
create table public.margin_templates(id uuid primary key, company_id uuid not null, hide_prices boolean not null default false, archived_at timestamptz);
create table public.normalized_customers(id uuid primary key, company_id uuid not null, margin_template_id uuid);
create function public.catalog_price_visible_v1(p_company uuid,p_customer uuid) returns boolean language sql stable as $$ select true $$;
insert into public.margin_templates values ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000001',false,null),('00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-000000000001',true,null);
insert into public.normalized_customers values
  ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000c2','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000000c3','00000000-0000-0000-0000-000000000001',null);
\ir ../../docs/sql-drafts/20261215-store-hide-prices.sql
\ir ../../docs/sql-drafts/20261215-store-hide-prices.sql
do $$ declare c uuid := '00000000-0000-0000-0000-000000000001'; begin
  if not public.catalog_price_visible_v1(c,'00000000-0000-0000-0000-0000000000c1') then raise exception 'visible store hidden'; end if;
  if public.catalog_price_visible_v1(c,'00000000-0000-0000-0000-0000000000c2') then raise exception 'catalog hide lost'; end if;
  if not public.catalog_price_visible_v1(c,'00000000-0000-0000-0000-0000000000c3') then raise exception 'no-catalog store hidden'; end if;
  update public.normalized_customers set hide_prices = true where id in ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000c3');
  if public.catalog_price_visible_v1(c,'00000000-0000-0000-0000-0000000000c1') then raise exception 'store hide ignored'; end if;
  if public.catalog_price_visible_v1(c,'00000000-0000-0000-0000-0000000000c3') then raise exception 'store hide ignored without catalog'; end if;
  if has_function_privilege('anon','public.catalog_price_visible_v1(uuid,uuid)','execute') then raise exception 'anon can execute'; end if;
end $$;
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/20261215-store-hide-prices.down.sql
\set ON_ERROR_STOP on
rollback;
do $$ begin
  if not exists(select 1 from information_schema.columns where table_name='normalized_customers' and column_name='hide_prices') then raise exception 'down ran while in use'; end if;
end $$;
update public.normalized_customers set hide_prices = false;
\ir ../../docs/sql-drafts/20261215-store-hide-prices.down.sql
do $$ begin
  if exists(select 1 from information_schema.columns where table_name='normalized_customers' and column_name='hide_prices') then raise exception 'column left'; end if;
  if public.catalog_price_visible_v1('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000c2') then raise exception 'down lost catalog hide'; end if;
end $$;
\ir ../../docs/sql-drafts/20261215-store-hide-prices.sql
\echo 'store hide prices pg17 ok'
