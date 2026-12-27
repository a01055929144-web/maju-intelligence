\set ON_ERROR_STOP on
do $$ begin
  if current_database()<>'store_catalog_page_first_test' or current_setting('server_version_num')::int/10000<>17
    then raise exception 'disposable_store_catalog_page_first_pg17_required'; end if;
end $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
-- Synthetic minimal schema with only the columns the function reads.
create table public.store_accounts(id uuid primary key, company_id uuid not null, store_profile_id uuid, customer_id uuid not null, show boolean not null default false);
create table public.product_categories(id uuid primary key, company_id uuid not null, parent_id uuid, level smallint not null, name text not null, is_active boolean not null default true);
create table public.product_catalog(id uuid primary key, company_id uuid not null, is_active boolean not null default true, category_id uuid,
  sales_product_name text, canonical_name text, purchase_product_name text, sales_spec text, sales_unit text, photo_url text,
  order_cutoff_days_before smallint, order_cutoff_time time);
create table public.pricing_promotions(id uuid primary key, company_id uuid not null, product_id uuid not null, display_name text, price bigint,
  tax_type text, badge text, starts_on date, ends_on date, stock numeric, per_store_limit numeric);
create table public.admin_audit_logs(action text, target_type text, metadata jsonb);
create sequence public.price_calls;
create function public.self_order_member(p_company uuid, p_account uuid, p_user uuid) returns uuid language sql stable as $$ select p_user $$;
create function public.store_order_eligibility(p_company uuid, p_account uuid, p_user uuid) returns text[] language sql stable as $$ select '{}'::text[] $$;
create function public.cx123_store_price_visible(p_company uuid, p_account uuid, p_blockers text[]) returns boolean language sql stable as
  $$ select show from public.store_accounts where id=p_account $$;
create function public.self_order_price_v2(p_company uuid, p_customer uuid, p_product uuid, p_date date, p_include_promise boolean default true)
  returns table(price bigint, tax_type text, includes_tax boolean, market boolean, source text, promise_until date) language plpgsql volatile as $$
begin
  perform nextval('public.price_calls');
  return query select (abs(hashtext(p_product::text)) % 10000)::bigint, 'taxable'::text, false, false, 'catalog'::text, p_date;
end $$;
insert into store_accounts values
  ('a0000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',null,'c0000000-0000-4000-8000-000000000001',false),
  ('a0000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001',null,'c0000000-0000-4000-8000-000000000002',true);
insert into product_categories values
  ('b0000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',null,1,'synthetic large'),
  ('b0000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001',2,'synthetic middle'),
  ('b0000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000002',3,'synthetic small');
insert into product_catalog(id,company_id,is_active,category_id,sales_product_name,sales_spec,sales_unit)
  select gen_random_uuid(),'00000000-0000-4000-8000-000000000001', i % 17 <> 0,
    ('b0000000-0000-4000-8000-00000000000'||(1+i%3))::uuid, 'item '||lpad((i*7%130)::text,3,'0'), 'spec '||i, 'EA'
  from generate_series(1,130) i;
insert into pricing_promotions select gen_random_uuid(), company_id, id, 'promo', 1000, 'taxable', '행사', current_date-1, current_date+1, null, null
  from product_catalog where sales_spec in ('spec 3','spec 4');
\ir ../../docs/sql-drafts/20261228-store-catalog-page-first.down.sql
-- production ACL (create or replace keeps it)
revoke all on function public.store_member_catalog_v2(uuid,uuid,date,uuid,text,text,text,text,integer) from public, anon, authenticated;
grant execute on function public.store_member_catalog_v2(uuid,uuid,date,uuid,text,text,text,text,integer) to service_role;
create table expected as
  select a.n, c.p, c.s, c.l, r.* from (values (1),(2)) a(n), (values (1,null::text,null::text),(2,null,null),(3,null,null),(1,'spec 1',null),(1,null,'synthetic middle')) c(p,s,l),
  lateral public.store_member_catalog_v2(('a0000000-0000-4000-8000-00000000000'||a.n)::uuid,'e0000000-0000-4000-8000-000000000001',current_date,null,null,c.l,null,c.s,c.p)
    with ordinality r;
\ir ../../docs/sql-drafts/20261228-store-catalog-page-first.sql
create table actual as
  select a.n, c.p, c.s, c.l, r.* from (values (1),(2)) a(n), (values (1,null::text,null::text),(2,null,null),(3,null,null),(1,'spec 1',null),(1,null,'synthetic middle')) c(p,s,l),
  lateral public.store_member_catalog_v2(('a0000000-0000-4000-8000-00000000000'||a.n)::uuid,'e0000000-0000-4000-8000-000000000001',current_date,null,null,c.l,null,c.s,c.p)
    with ordinality r;
do $$ declare before_calls bigint; begin
  if (select count(*) from expected)=0 or (select count(*) from expected where promotions<>'[]'::jsonb)=0 or (select count(*) from expected where price is not null)=0
    then raise exception 'fixture_too_weak'; end if;
  if exists(select * from expected except all select * from actual) or exists(select * from actual except all select * from expected)
    then raise exception 'result_changed'; end if;
  -- price is computed only for the page (≤50), not for every active product
  before_calls := nextval('public.price_calls');
  perform * from public.store_member_catalog_v2('a0000000-0000-4000-8000-000000000002','e0000000-0000-4000-8000-000000000001',current_date);
  if nextval('public.price_calls') - before_calls - 1 > 50 then raise exception 'priced_more_than_page'; end if;
  if has_function_privilege('anon','public.store_member_catalog_v2(uuid,uuid,date,uuid,text,text,text,text,integer)','execute')
    or has_function_privilege('authenticated','public.store_member_catalog_v2(uuid,uuid,date,uuid,text,text,text,text,integer)','execute')
    or not has_function_privilege('service_role','public.store_member_catalog_v2(uuid,uuid,date,uuid,text,text,text,text,integer)','execute')
    then raise exception 'acl_changed'; end if;
  if (select count(*) from admin_audit_logs)<>1 then raise exception 'audit_missing'; end if;
end $$;
\ir ../../docs/sql-drafts/20261228-store-catalog-page-first.down.sql
do $$ declare before_calls bigint; begin
  before_calls := nextval('public.price_calls');
  perform * from public.store_member_catalog_v2('a0000000-0000-4000-8000-000000000002','e0000000-0000-4000-8000-000000000001',current_date);
  if nextval('public.price_calls') - before_calls - 1 <= 50 then raise exception 'down_did_not_restore_old_body'; end if;
end $$;
\echo 'store catalog page-first PG17 OK'
