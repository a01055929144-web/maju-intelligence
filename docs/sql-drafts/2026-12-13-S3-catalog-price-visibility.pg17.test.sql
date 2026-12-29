\set ON_ERROR_STOP on
create extension if not exists pgcrypto;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end $$;
create table public.margin_templates(id uuid primary key,company_id uuid not null,name text not null,archived_at timestamptz);
create table public.normalized_customers(id uuid primary key,company_id uuid not null,margin_template_id uuid);
\ir 2026-12-13-S3-catalog-price-visibility.sql

insert into public.margin_templates(id,company_id,name,hide_prices) values
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','숨김',true),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','공개',false);
insert into public.normalized_customers(id,company_id,margin_template_id) values
 ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001'),
 ('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002'),
 ('30000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001',null);

do $$ begin
 if public.catalog_price_visible_v1('10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001') then raise exception 'hidden_catalog_leaked_price'; end if;
 if not public.catalog_price_visible_v1('10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002') then raise exception 'visible_catalog_hidden'; end if;
 if not public.catalog_price_visible_v1('10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000003') then raise exception 'default_catalog_hidden'; end if;
 if not public.catalog_price_visible_v1('90000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001') then raise exception 'cross_company_result_not_closed_to_default'; end if;
 if has_function_privilege('anon','public.catalog_price_visible_v1(uuid,uuid)','execute') or has_function_privilege('authenticated','public.catalog_price_visible_v1(uuid,uuid)','execute') or not has_function_privilege('service_role','public.catalog_price_visible_v1(uuid,uuid)','execute') then raise exception 'catalog_visibility_acl_wrong'; end if;
end $$;

update public.margin_templates set hide_prices=false;
\ir 2026-12-13-S3-catalog-price-visibility.down.sql
do $$ begin
 if to_regprocedure('public.catalog_price_visible_v1(uuid,uuid)') is not null then raise exception 'down_left_function'; end if;
 if exists(select 1 from information_schema.columns where table_schema='public' and table_name='margin_templates' and column_name='hide_prices') then raise exception 'down_left_column'; end if;
end $$;
