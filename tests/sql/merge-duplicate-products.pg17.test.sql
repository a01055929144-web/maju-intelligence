\set ON_ERROR_STOP on
-- 12/22 중복 상품 9묶음 합치기 초안 시험(버리는 PG17 DB, 합성 단가).
do $$ begin if current_setting('server_version_num')::int / 10000 <> 17 then raise exception 'pg17_required'; end if; end $$;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end $$;
create table public.companies(id uuid primary key);
create table public.product_catalog(id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id), product_code text, canonical_name text, tax_type text, purchase_price numeric not null default 0, is_active boolean not null default true, updated_at timestamptz not null default now(), unique(company_id,id), unique(company_id,product_code));
create table public.supplier_products(id uuid primary key default gen_random_uuid(), company_id uuid not null, raw_unit text, latest_cost numeric, cost_confirmed boolean not null default false, updated_at timestamptz not null default now(), unique(company_id,id));
create table public.supplier_product_matches(id uuid primary key default gen_random_uuid(), company_id uuid not null, supplier_product_id uuid not null, product_catalog_id uuid not null, match_status text not null, candidate_rank int, match_score numeric not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint supplier_product_matches_pair_key unique(company_id,supplier_product_id,product_catalog_id),
  foreign key(company_id,product_catalog_id) references public.product_catalog(company_id,id) on delete cascade,
  foreign key(company_id,supplier_product_id) references public.supplier_products(company_id,id) on delete cascade);
create unique index on public.supplier_product_matches(company_id,supplier_product_id) where match_status in ('auto','confirmed');
create unique index on public.supplier_product_matches(company_id,supplier_product_id,candidate_rank) where match_status='candidate';
create table public.purchase_receipt_lines(id uuid primary key default gen_random_uuid(), company_id uuid not null, product_catalog_id uuid, unit_price numeric not null, foreign key(company_id,product_catalog_id) references public.product_catalog(company_id,id) on delete set null (product_catalog_id));
create table public.pricing_items(company_id uuid not null, product_id uuid not null, price bigint not null default 0, primary key(company_id,product_id), foreign key(company_id,product_id) references public.product_catalog(company_id,id) on delete cascade);
create table public.store_order_lines(id uuid primary key default gen_random_uuid(), product_id uuid references public.product_catalog(id));

\set c '''04ebb7bb-8da0-4723-8211-f2a947939344'''
insert into public.companies values (:c), ('00000000-0000-4000-8000-000000000002');
insert into public.product_catalog(company_id,product_code,canonical_name,tax_type,purchase_price)
select :c, code, name, tax, 100 from (values
 ('P-000874','한련화(야채)','exempt'),('P-000770','한련화(야채) [10g내외]','exempt'),('P-000773','한련화(야채) [10g내외]','exempt'),('P-000781','한련화(야채) [10g내외]','exempt'),
 ('P-000843','춘장(진미/짜장)','taxable'),('P-000755','춘장(진미/짜장) [300G*30EA]','taxable'),('P-000776','춘장(진미/짜장) [300G*30EA]','taxable'),
 ('P-000758','생/캐슈넛/베트남 [[1kg*10]]','exempt'),('P-000774','생/캐슈넛/베트남 [[1kg*10]]','exempt'),('P-000777','생/캐슈넛/베트남 [[1kg*10]]','exempt'),
 ('P-000757','혼다시(다시노모도) [1KG*10EA]','taxable'),('P-000775','혼다시(다시노모도) [1KG*10EA]','taxable'),
 ('P-000894','혼다시(아지노모도)','taxable'),('P-000766','혼다시(아지노모도) [1KG*12EA]','taxable'),
 ('P-000892','피칸홀','taxable'),('P-000866','피칸홀','taxable'),
 ('P-000771','비타민(2kg)[박스] [box]','exempt'),('P-000068','비타민(2kg)[박스]','exempt'),
 ('P-000772','적근대(2kg)[박스] [box]','exempt'),('P-000067','적근대(2kg)[박스]','exempt'),
 ('P-000935','스파게티(데체코/12번)','taxable'),('P-000789','스파게티(데체코/12번) [1kg*12]','taxable'),
 ('P-000001','무관 상품','exempt')) v(code,name,tax);
-- 다른 회사의 같은 상품코드는 절대 바뀌면 안 된다.
insert into public.product_catalog(company_id,product_code,canonical_name,tax_type) values ('00000000-0000-4000-8000-000000000002','P-000770','한련화(야채)','exempt');
-- 상품마다 확정 연결 1개 + 매입 이력 1건 + 판매가 1건.
insert into public.supplier_products(id,company_id,raw_unit,latest_cost,cost_confirmed) select id, company_id, 'EA', 100, true from public.product_catalog;
insert into public.supplier_product_matches(company_id,supplier_product_id,product_catalog_id,match_status,match_score) select company_id,id,id,'confirmed',100 from public.product_catalog;
insert into public.purchase_receipt_lines(company_id,product_catalog_id,unit_price) select company_id,id,100 from public.product_catalog;
insert into public.pricing_items(company_id,product_id,price) select company_id,id,110 from public.product_catalog;
-- 후보: 옮길 연결과 겹침(775→757), 판매중지될 상품을 가리킴(874→773), 무관(001→874).
create function pg_temp.pid(code text) returns uuid language sql as $$ select id from public.product_catalog where company_id='04ebb7bb-8da0-4723-8211-f2a947939344' and product_code=code $$;
insert into public.supplier_product_matches(company_id,supplier_product_id,product_catalog_id,match_status,candidate_rank) values
 (:c,pg_temp.pid('P-000775'),pg_temp.pid('P-000757'),'candidate',1),
 (:c,pg_temp.pid('P-000874'),pg_temp.pid('P-000773'),'candidate',1),
 (:c,pg_temp.pid('P-000001'),pg_temp.pid('P-000874'),'candidate',1);
create table before_state as
 select 'p' k, id, to_jsonb(p)-'updated_at' j from public.product_catalog p union all
 select 'm', id, to_jsonb(m)-'updated_at' from public.supplier_product_matches m union all
 select 'r', id, to_jsonb(r) from public.purchase_receipt_lines r union all
 select 's', id, to_jsonb(s)-'updated_at' from public.supplier_products s;

-- 1) 합칠 상품이 주문에 쓰였으면 전부 중단하고 아무것도 바꾸지 않는다.
insert into public.store_order_lines(product_id) values (pg_temp.pid('P-000770'));
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/20261222-merge-duplicate-products.sql
rollback;
\set ON_ERROR_STOP on
do $$ begin
  if to_regclass('public.product_merge_backup_20261222') is not null then raise exception 'guard_not_atomic'; end if;
  if exists(select 1 from public.product_catalog where not is_active) then raise exception 'guard_changed_product'; end if;
end $$;
delete from public.store_order_lines;

-- 2) 적용 + 재실행.
\ir ../../docs/sql-drafts/20261222-merge-duplicate-products.sql
\ir ../../docs/sql-drafts/20261222-merge-duplicate-products.sql
do $$
declare c constant uuid := '04ebb7bb-8da0-4723-8211-f2a947939344';
begin
  if (select count(*) from public.product_catalog where company_id=c and not is_active) <> 13 then raise exception 'inactive_count'; end if;
  if (select count(*) from public.product_catalog where company_id=c and is_active) <> 10 then raise exception 'active_count'; end if;
  if exists(select 1 from public.product_catalog where company_id<>c and not is_active) then raise exception 'other_company_changed'; end if;
  if exists(select 1 from public.supplier_product_matches m join public.product_catalog p on p.id=m.product_catalog_id where not p.is_active) then raise exception 'match_to_inactive'; end if;
  if exists(select 1 from public.purchase_receipt_lines r join public.product_catalog p on p.id=r.product_catalog_id where not p.is_active) then raise exception 'receipt_to_inactive'; end if;
  if (select count(*) from public.purchase_receipt_lines) <> 24 or (select count(*) from public.supplier_product_matches where match_status='confirmed') <> 24 then raise exception 'rows_lost'; end if;
  if (select count(*) from public.supplier_product_matches where product_catalog_id=pg_temp.pid('P-000874') and match_status='confirmed') <> 4 then raise exception 'nasturtium_links'; end if;
  if (select count(*) from public.supplier_product_matches where product_catalog_id=pg_temp.pid('P-000894') and match_status='confirmed') <> 2 then raise exception 'ajinomoto_links'; end if;
  if (select product_catalog_id from public.supplier_product_matches where supplier_product_id=pg_temp.pid('P-000775')) <> pg_temp.pid('P-000757') then raise exception 'dashinomoto_link'; end if;
  if (select count(*) from public.supplier_product_matches where match_status='candidate') <> 1 then raise exception 'candidates'; end if;
  if (select count(*) from public.supplier_products where not cost_confirmed) <> 2 then raise exception 'stale_cost'; end if;
  if exists(select 1 from public.product_catalog where purchase_price not in (100,0)) or (select count(*) from public.pricing_items where price=110) <> 24 then raise exception 'price_changed'; end if;
  if has_table_privilege('anon','public.product_merge_backup_20261222','select') or has_table_privilege('authenticated','public.product_merge_backup_20261222','select') then raise exception 'backup_acl'; end if;
end $$;

-- 3) 합친 뒤 새로 저장된 이력은 남기고, 이전 상태는 정확히 되돌린다.
insert into public.purchase_receipt_lines(id,company_id,product_catalog_id,unit_price) values ('90000000-0000-4000-8000-000000000001',:c,pg_temp.pid('P-000874'),120);
\ir ../../docs/sql-drafts/20261222-merge-duplicate-products.down.sql
do $$ begin
  if exists((select * from before_state) except (
    select 'p', id, to_jsonb(p)-'updated_at' from public.product_catalog p union all
    select 'm', id, to_jsonb(m)-'updated_at' from public.supplier_product_matches m union all
    select 'r', id, to_jsonb(r) from public.purchase_receipt_lines r union all
    select 's', id, to_jsonb(s)-'updated_at' from public.supplier_products s)) then raise exception 'down_mismatch'; end if;
  if (select product_catalog_id from public.purchase_receipt_lines where id='90000000-0000-4000-8000-000000000001') <> pg_temp.pid('P-000874') then raise exception 'down_new_receipt'; end if;
  if to_regclass('public.product_merge_backup_20261222') is not null then raise exception 'down_backup_left'; end if;
end $$;
select 'merge duplicate products PG17 ok' as result;
