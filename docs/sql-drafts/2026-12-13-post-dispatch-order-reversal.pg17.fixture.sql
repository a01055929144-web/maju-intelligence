\set ON_ERROR_STOP on
do $$ begin
  if current_setting('server_version_num')::int not between 170000 and 179999 then
    raise exception 'PostgreSQL 17 required';
  end if;
end $$;
do $roles$ begin
  if not exists(select 1 from pg_roles where rolname='service_role') then
    create role service_role nologin bypassrls;
  end if;
  if not exists(select 1 from pg_roles where rolname='anon') then
    create role anon nologin;
  end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then
    create role authenticated nologin;
  end if;
end $roles$;
create extension if not exists pgcrypto;

-- Production ERP/inventory migrations need only these surrounding tenant/catalog keys.
-- The document, ledger, cancellation and inventory objects below are loaded unchanged.
create table public.companies(id uuid primary key);
create table public.normalized_customers(
  id uuid primary key, company_id uuid not null references public.companies(id),
  customer_name text not null, unique(company_id,id)
);
create table public.product_suppliers(
  id uuid primary key, company_id uuid not null references public.companies(id),
  name text not null, unique(company_id,id)
);
create table public.company_members(
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id), user_id uuid,
  status text not null, role text not null, permission_role text, unique(company_id,id)
);
create table public.delivery_territories(
  id uuid primary key, company_id uuid not null references public.companies(id), unique(company_id,id)
);
create table public.product_catalog(
  id uuid primary key, company_id uuid not null references public.companies(id),
  product_name text not null, sales_unit text, unique(company_id,id)
);
create table public.supplier_products(
  id uuid primary key, company_id uuid not null references public.companies(id), unique(company_id,id)
);
create table public.supplier_product_matches(
  company_id uuid not null, supplier_product_id uuid not null,
  product_catalog_id uuid not null, match_status text not null
);

\ir ../../supabase/migrations/20261016190000_erp_phase_1_documents_ledger.sql
\ir ../../supabase/migrations/20261016200000_erp_phase_1b_v2.sql
\ir ../../supabase/migrations/20261016202000_inventory_phase_1.sql

create table public.store_orders(
  id uuid primary key, company_id uuid not null, customer_id uuid not null,
  status text not null, revision integer not null, updated_at timestamptz not null default now()
);
create table public.business_document_payment_allocations(
  id uuid primary key default gen_random_uuid(), company_id uuid not null, document_id uuid not null
);
create table public.admin_audit_logs(
  id uuid primary key default gen_random_uuid(), actor_user_id uuid, company_id uuid not null,
  action text not null, target_type text, target_id uuid, metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

\ir 2026-12-13-post-dispatch-order-reversal.sql

insert into public.companies(id) values
  ('00000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002');
insert into public.normalized_customers(id,company_id,customer_name) values
  ('30000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','합성 매장');
insert into public.product_catalog(id,company_id,product_name,sales_unit) values
  ('80000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','합성 상품','BOX');
insert into public.company_members(company_id,user_id,status,role) values
  ('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','active','owner'),
  ('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','inactive','manager'),
  ('00000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003','active','owner');
insert into public.store_orders values
  ('20000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','in_delivery',3,now()),
  ('20000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','delivered',4,now()),
  ('20000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','in_delivery',2,now()),
  ('20000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','in_delivery',2,now()),
  ('20000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','in_delivery',2,now()),
  ('20000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','in_delivery',2,now());
insert into public.business_documents(
  id,company_id,customer_id,document_type,document_number,document_date,
  partner_name_snapshot,source_type,source_id,source_key,status,created_by_name,original_document_id
) values
  ('40000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','sale','SALE-2026-000001','2026-12-13','합성 매장','order','20000000-0000-4000-8000-000000000001','order:20000000-0000-4000-8000-000000000001','draft','검증',null),
  ('40000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','sale','SALE-2026-000002','2026-12-13','합성 매장','order','20000000-0000-4000-8000-000000000002','order:20000000-0000-4000-8000-000000000002','confirmed','검증',null),
  ('40000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','sale','SALE-2026-000003','2026-12-13','합성 매장','order','20000000-0000-4000-8000-000000000003','order:20000000-0000-4000-8000-000000000003','confirmed','검증',null),
  ('40000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','sale','SALE-2026-000004','2026-12-13','합성 매장','order','20000000-0000-4000-8000-000000000004','order:20000000-0000-4000-8000-000000000004','confirmed','검증',null),
  ('40000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','sale','SALE-2026-000005','2026-12-13','합성 매장','order','20000000-0000-4000-8000-000000000005','order:20000000-0000-4000-8000-000000000005','confirmed','검증',null),
  ('40000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','sale','SALE-2026-000006','2026-12-13','합성 매장','order','20000000-0000-4000-8000-000000000006','order:20000000-0000-4000-8000-000000000006','confirmed','검증',null),
  ('40000000-0000-4000-8000-000000000007','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','sale_return','RETURN-2026-000007','2026-12-13','합성 매장','manual',null,null,'confirmed','검증','40000000-0000-4000-8000-000000000003');
insert into public.business_document_lines(
  company_id,document_id,sort_order,product_catalog_id,product_name_snapshot,
  unit_snapshot,tax_type_snapshot,quantity,unit_price
) values (
  '00000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001',0,
  '80000000-0000-4000-8000-000000000001','합성 상품','BOX','taxable',3,1000
);
insert into public.product_inventory_settings(company_id,product_catalog_id,tracking_enabled) values
  ('00000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001',true);
insert into public.product_unit_conversions(company_id,product_catalog_id,unit_name,base_quantity,is_base,is_confirmed) values
  ('00000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001','BOX',1,true,true);
insert into public.inventory_movements(
  company_id,product_catalog_id,movement_type,quantity_delta,value_delta,unit_cost,business_date,reason,idempotency_key
) values (
  '00000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001','adjustment',10,8000,800,'2026-12-13','합성 기초재고','reversal-fixture-opening'
);
insert into public.inventory_balances(company_id,product_catalog_id,on_hand_quantity,inventory_value,average_unit_cost) values
  ('00000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001',10,8000,800);
select public.confirm_business_document(
  '00000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001','대표'
);
do $$ begin
  perform set_config('app.erp_document_transition','tax_lock',true);
  update public.business_documents set tax_invoice_locked_at=now(),updated_at=now()
  where id='40000000-0000-4000-8000-000000000005';
  perform set_config('app.erp_document_transition','',true);
end $$;
insert into public.business_document_payment_allocations(company_id,document_id) values
  ('00000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000004');
insert into public.partner_ledger_entries(
  company_id,partner_type,customer_id,entry_date,entry_type,amount,supply_amount,tax_amount,
  source_document_id,idempotency_key,created_by_name
) values (
  '00000000-0000-4000-8000-000000000001','customer','30000000-0000-4000-8000-000000000001','2026-12-13',
  'sale',1100,1000,100,'40000000-0000-4000-8000-000000000006',
  'document:40000000-0000-4000-8000-000000000006:confirm','검증'
);
