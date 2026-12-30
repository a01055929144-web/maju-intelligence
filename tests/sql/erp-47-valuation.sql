-- 빈 로컬 테스트 DB 전용
begin;
create role anon;
create role authenticated;
create role service_role;
create table companies(id uuid primary key);
create table inventory_movements(company_id uuid,product_catalog_id uuid,business_date date,quantity_delta numeric,value_delta numeric);
create table product_catalog(company_id uuid,id uuid,product_code text,canonical_name text,purchase_product_name text,sales_unit text);
create table product_unit_conversions(company_id uuid,product_catalog_id uuid,unit_name text,is_base boolean,is_confirmed boolean);
\ir ../../supabase/migrations/20261230211500_inventory_valuation_draft.sql
do $$
declare
  c uuid := gen_random_uuid();
  i uuid := gen_random_uuid();
  v jsonb;
begin
  insert into companies values(c);
  insert into product_catalog values(c,i,'T','합성',null,'EA');
  insert into inventory_movements values(c,i,'2025-11-30',2,30),(c,i,'2025-12-31',-1,-15),(c,i,'2026-01-01',8,80),(gen_random_uuid(),i,'2025-12-02',1,1);
  v := inventory_month_valuation(c,'2025-12-01');
  if v->'closedAt' <> 'null'::jsonb or not (v->'items' @> '[{"quantity":1,"average":15,"amount":15}]') then raise exception 'preview'; end if;
  v := inventory_month_valuation(c,'2025-12-01','A');
  insert into inventory_movements values(c,i,'2025-12-20',-1,-15);
  if v <> inventory_month_valuation(c,'2025-12-01','B') or v <> inventory_month_valuation(c,'2025-12-01') then raise exception 'snapshot'; end if;
  if inventory_month_valuation(c,'2026-01-01') #>> '{items,0,amount}' <> '80' then raise exception 'next month'; end if;
end $$;
rollback;
