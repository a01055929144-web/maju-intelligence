\set ON_ERROR_STOP on
-- 12/22 ERP 품목 마스터 초안 시험(버리는 PG17 DB, 합성 자료).
do $$ begin if current_setting('server_version_num')::int / 10000 <> 17 then raise exception 'pg17_required'; end if; end $$;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end $$;
create table public.companies(id uuid primary key);
create table public.product_suppliers(id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id), name text not null, unique(company_id,id), unique(company_id,name));
create table public.product_catalog(id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id), source text not null default 'manual', source_key text,
  product_code text, canonical_name text, purchase_product_name text not null, purchase_spec text, sales_spec text, purchase_unit text not null default 'EA', sales_unit text,
  purchase_price numeric not null default 0, match_status text not null default 'matched', is_active boolean not null default true, created_by_name text, updated_at timestamptz not null default now(),
  unique(company_id,id), unique(company_id,product_code), unique(company_id,source,source_key));
create table public.purchase_receipt_lines(id uuid primary key default gen_random_uuid(), company_id uuid not null, product_catalog_id uuid, quantity numeric, foreign key(company_id,product_catalog_id) references public.product_catalog(company_id,id) on delete set null (product_catalog_id));
create function public.product_catalog_lock_product_code() returns trigger language plpgsql as $$ begin return new; end $$;
create trigger product_catalog_lock_product_code before update of product_code on public.product_catalog for each row execute function public.product_catalog_lock_product_code();

\set c '''00000000-0000-4000-8000-000000000001'''
\set o '''00000000-0000-4000-8000-000000000002'''
insert into public.companies values (:c),(:o);
insert into public.product_suppliers(company_id,name) values (:c,'합성농산');
insert into public.product_catalog(id,company_id,product_code,canonical_name,purchase_product_name) values
 ('10000000-0000-4000-8000-000000000001',:c,'P-000001','무','무 [ea]'),
 ('10000000-0000-4000-8000-000000000002',:c,'P-000002','배','배 [ea]'),
 ('10000000-0000-4000-8000-000000000003',:c,'P-000003','손으로 숨긴 상품','손으로 숨긴 상품'),
 ('20000000-0000-4000-8000-000000000001',:o,'P-000001','다른 회사 상품','다른 회사 상품');
update public.product_catalog set is_active=false where product_code='P-000003';

\ir ../../docs/sql-drafts/20261222-product-master-import.sql
\ir ../../docs/sql-drafts/20261222-product-master-import.sql

alter table public.product_catalog add column tax_type text check(tax_type in ('taxable','exempt'));
\ir ../../docs/sql-drafts/20261222-product-master-import-tax.sql
create function pg_temp.fails(p_sql text, p_like text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm like p_like then return; end if; raise exception 'unexpected: %', sqlerrm; end;
  raise exception 'should_fail: %', p_like;
end $$;
create function pg_temp.ok(p boolean, p_name text) returns void language plpgsql as $$ begin if p is not true then raise exception 'failed: %', p_name; end if; end $$;

-- 거절: 중복 코드, 남의 상품, 자동 번호를 ERP 코드로 넣기, 코드 충돌. 하나라도 틀리면 아무것도 바뀌지 않는다.
select pg_temp.fails($q$select public.apply_product_master('00000000-0000-4000-8000-000000000001','f.xlsx','대표','[{"code":"01","sourceName":"a","name":"a"},{"code":"01","sourceName":"b","name":"b"}]')$q$,'product_master_duplicate_code%');
select pg_temp.fails($q$select public.apply_product_master('00000000-0000-4000-8000-000000000001','f.xlsx','대표','[{"code":"01","sourceName":"a","name":"a","productId":"20000000-0000-4000-8000-000000000001"}]')$q$,'product_master_product_missing');
select pg_temp.fails($q$select public.apply_product_master('00000000-0000-4000-8000-000000000001','f.xlsx','대표','[{"code":"P-000009","sourceName":"a","name":"a"}]')$q$,'product_master_invalid_rows');
select pg_temp.fails($q$select public.apply_product_master('00000000-0000-4000-8000-000000000001','f.xlsx','대표','[]')$q$,'product_master_invalid_rows');

update public.product_catalog set tax_type='exempt' where company_id=:c and product_code='P-000001';
\set rows '''[{"code":"000002","taxType":"taxable","sourceName":"무 [ea]","name":"무","unit":"ea","supplier":"합성농산","productId":"10000000-0000-4000-8000-000000000001"},{"code":"02089","taxType":"exempt","sourceName":"배 [ea]","name":"배","unit":"ea","supplier":"새매입처","productId":"10000000-0000-4000-8000-000000000002"},{"code":"01500","taxType":"taxable","sourceName":"귤 [box]","name":"귤","unit":"box","supplier":"새매입처"},{"code":"01501","sourceName":"감 [1KG*10EA]","name":"감","spec":"1KG*10EA"},{"code":"01502","sourceName":"밤","name":"밤"}]'''
select public.apply_product_master(:c,'master.xlsx','대표',:rows::jsonb) as r \gset
select pg_temp.ok((:'r'::jsonb->>'updated')::int=2 and (:'r'::jsonb->>'created')::int=3,'counts');
select pg_temp.ok((select product_code from public.product_catalog where id='10000000-0000-4000-8000-000000000001')='000002','leading zeros kept');
select pg_temp.ok((select count(*) from public.product_catalog where company_id=:c and not is_active and auto_activate and purchase_price=0)=3,'new products hidden');
select pg_temp.ok((select s.name from public.product_catalog p join public.product_suppliers s on s.id=p.default_supplier_id where p.product_code='02089')='새매입처','supplier created');
select pg_temp.ok((select product_code from public.product_catalog where company_id=:o)='P-000001','other company untouched');
select pg_temp.ok((select tax_type from public.product_catalog where company_id=:c and product_code='000002')='exempt','existing tax wins');
select pg_temp.ok((select tax_type from public.product_catalog where company_id=:c and product_code='02089')='exempt','fill blank');
select pg_temp.ok((select tax_type from public.product_catalog where company_id=:c and product_code='01500')='taxable','new tax');
-- 같은 파일을 다시 올리면 바뀌는 것이 없다(id는 화면이 코드로 찾아 채운다).
select pg_temp.ok((public.apply_product_master(:c,'master.xlsx','대표',(select jsonb_agg(e||jsonb_build_object('productId',(select id from public.product_catalog p where p.company_id=:c and p.product_code=e->>'code'))) from jsonb_array_elements(:rows::jsonb) e))->>'importId') is null,'idempotent');
select pg_temp.fails($q$select public.apply_product_master('00000000-0000-4000-8000-000000000001','f.xlsx','대표','[{"code":"01500","sourceName":"a","name":"a"}]')$q$,'product_master_code_conflict%');
-- ERP 코드가 된 뒤에는 바꿀 수 없다.
select pg_temp.fails($q$update public.product_catalog set product_code='X' where product_code='000002'$q$,'품목코드는 변경할 수 없습니다%');
select pg_temp.fails($q$update public.product_catalog set product_code=null where product_code='P-000003'$q$,'품목코드는 변경할 수 없습니다%');

-- 매입하면 켜진다. 반품만 있거나 손으로 숨긴 상품은 켜지 않는다.
insert into public.purchase_receipt_lines(company_id,product_catalog_id,quantity) select company_id,id,case when product_code='01501' then -1 else 2 end from public.product_catalog where company_id=:c and product_code in ('01500','01501','P-000003');
select pg_temp.ok((select is_active and not auto_activate from public.product_catalog where product_code='01500'),'activated by purchase');
select pg_temp.ok((select not is_active from public.product_catalog where product_code='01501'),'return does not activate');
select pg_temp.ok((select not is_active from public.product_catalog where product_code='P-000003'),'hand hidden stays hidden');
update public.product_catalog set is_active=false where product_code='01500';
insert into public.purchase_receipt_lines(company_id,product_catalog_id,quantity) select company_id,id,1 from public.product_catalog where product_code='01500';
select pg_temp.ok((select not is_active from public.product_catalog where product_code='01500'),'hidden again by hand stays hidden');

-- 되돌리기: 코드 복구, 안 쓴 새 상품만 삭제.
select pg_temp.fails($q$select public.restore_product_master_import('00000000-0000-4000-8000-000000000001',gen_random_uuid())$q$,'product_master_restore_not_latest');
select public.restore_product_master_import(:c,(:'r'::jsonb->>'importId')::uuid) as u \gset
select pg_temp.ok((:'u'::jsonb->>'restoredCodes')::int=2 and (:'u'::jsonb->>'deleted')::int=1 and (:'u'::jsonb->>'kept')::int=2,'restore counts');
select pg_temp.ok((select product_code from public.product_catalog where id='10000000-0000-4000-8000-000000000001')='P-000001','code restored');
select pg_temp.ok(not has_function_privilege('anon','public.apply_product_master(uuid,text,text,jsonb)','execute') and not has_function_privilege('authenticated','public.restore_product_master_import(uuid,uuid)','execute') and has_function_privilege('service_role','public.apply_product_master(uuid,text,text,jsonb)','execute'),'permissions');

select pg_temp.ok((select tax_type is null from public.product_catalog where company_id=:c and product_code='P-000002'),'restore blank');
\ir ../../docs/sql-drafts/20261222-product-master-import-tax.down.sql
update public.product_catalog set auto_activate=false;
\ir ../../docs/sql-drafts/20261222-product-master-import.down.sql
select pg_temp.ok(not exists(select 1 from information_schema.columns where table_name='product_catalog' and column_name='auto_activate'),'down');
select pg_temp.fails($q$update public.product_catalog set product_code='X' where product_code='P-000001'$q$,'품목코드는 변경할 수 없습니다%');
\echo product master import: ok
