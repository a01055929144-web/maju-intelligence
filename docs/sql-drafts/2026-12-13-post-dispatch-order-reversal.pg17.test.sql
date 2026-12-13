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

select public.reverse_dispatched_store_order_v1(
  '00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',3,'출고 취소',
  '60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','대표');
select public.reverse_dispatched_store_order_v1(
  '00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',3,'출고 취소',
  '60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','대표');
do $$ begin
  assert (public.reverse_dispatched_store_order_v1(
    '00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',3,'출고 취소',
    '60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','대표')->>'replayed')::boolean;
end $$;
do $$ begin
  assert (select status='cancelled' and revision=4 from public.store_orders where id='20000000-0000-4000-8000-000000000001');
  assert (select status='cancelled' from public.business_documents where id='40000000-0000-4000-8000-000000000001');
  assert (select sum(amount)=0 from public.partner_ledger_entries where source_document_id='40000000-0000-4000-8000-000000000001');
  assert (select sum(quantity_delta)=0 from public.inventory_movements where source_document_id='40000000-0000-4000-8000-000000000001');
  assert (select count(*)=1 from public.inventory_movements
    where source_document_id='40000000-0000-4000-8000-000000000001'
      and movement_type='sale_out' and quantity_delta=-3);
  assert (select count(*)=1 from public.inventory_movements
    where source_document_id='40000000-0000-4000-8000-000000000001'
      and movement_type='revision' and quantity_delta=3);
  assert (select applied_base_quantity=0 from public.inventory_document_positions
    where source_document_id='40000000-0000-4000-8000-000000000001'
      and product_catalog_id='80000000-0000-4000-8000-000000000001');
  assert (select on_hand_quantity=10 and inventory_value=8000 from public.inventory_balances
    where company_id='00000000-0000-4000-8000-000000000001'
      and product_catalog_id='80000000-0000-4000-8000-000000000001');
  assert (select count(*)=1 from public.business_document_events
    where document_id='40000000-0000-4000-8000-000000000001' and event_type='delete');
  assert (select count(*)=1 from public.admin_audit_logs where action='dispatched_store_order_reversed');
end $$;

do $$ begin
  begin
    perform public.reverse_dispatched_store_order_v1(
      '00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',3,'다른 사유',
      '60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','대표');
    raise exception 'expected_idempotency_conflict';
  exception when others then assert sqlerrm='post_dispatch_order_reversal_idempotency_conflict',sqlerrm; end;
  begin
    perform public.reverse_dispatched_store_order_v1(
      '00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000006',99,'revision',
      '60000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','대표');
    raise exception 'expected_revision_conflict';
  exception when others then assert sqlerrm='post_dispatch_order_reversal_state_conflict',sqlerrm; end;
  begin
    perform public.reverse_dispatched_store_order_v1(
      '00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000006',2,' ',
      '60000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','대표');
    raise exception 'expected_invalid_reason';
  exception when others then assert sqlerrm='post_dispatch_order_reversal_invalid_request',sqlerrm; end;
  begin
    perform public.reverse_dispatched_store_order_v1(
      '00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000006',2,'다른 회사 actor',
      '60000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000003','타사 대표');
    raise exception 'expected_company_actor_rejection';
  exception when others then assert sqlerrm='post_dispatch_order_reversal_actor_forbidden',sqlerrm; end;
end $$;

do $$
declare c record;
begin
  for c in select * from (values
    ('post_dispatch_order_reversal_state_conflict','20000000-0000-4000-8000-000000000002'::uuid,4,'10000000-0000-4000-8000-000000000001'::uuid,'70000000-0000-4000-8000-000000000001'::uuid),
    ('post_dispatch_order_reversal_return_linked','20000000-0000-4000-8000-000000000003'::uuid,2,'10000000-0000-4000-8000-000000000001'::uuid,'70000000-0000-4000-8000-000000000002'::uuid),
    ('post_dispatch_order_reversal_payment_linked','20000000-0000-4000-8000-000000000004'::uuid,2,'10000000-0000-4000-8000-000000000001'::uuid,'70000000-0000-4000-8000-000000000003'::uuid),
    ('post_dispatch_order_reversal_tax_invoice_linked','20000000-0000-4000-8000-000000000005'::uuid,2,'10000000-0000-4000-8000-000000000001'::uuid,'70000000-0000-4000-8000-000000000004'::uuid),
    ('post_dispatch_order_reversal_actor_forbidden','20000000-0000-4000-8000-000000000006'::uuid,2,'10000000-0000-4000-8000-000000000002'::uuid,'70000000-0000-4000-8000-000000000005'::uuid)
  ) x(message,order_id,revision,actor_id,request_id)
  loop
    begin
      perform public.reverse_dispatched_store_order_v1(
        '00000000-0000-4000-8000-000000000001',c.order_id,c.revision,'거절 확인',c.request_id,c.actor_id,'검증');
      raise exception 'expected_%',c.message;
    exception when others then
      assert sqlerrm=c.message, format('expected %s got %s',c.message,sqlerrm);
    end;
  end loop;
end $$;

create function public.fail_late_order_reversal() returns trigger language plpgsql as $$
begin if old.id='20000000-0000-4000-8000-000000000006' then raise exception 'late_order_failure'; end if; return new; end $$;
create trigger fail_late_order_reversal before update on public.store_orders
for each row execute function public.fail_late_order_reversal();
do $$ begin
  begin
    perform public.reverse_dispatched_store_order_v1(
      '00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000006',2,'롤백 확인',
      '70000000-0000-4000-8000-000000000006','10000000-0000-4000-8000-000000000001','대표');
    raise exception 'expected_late_order_failure';
  exception when others then assert sqlerrm='late_order_failure',sqlerrm; end;
  assert (select status='confirmed' from public.business_documents where id='40000000-0000-4000-8000-000000000006');
  assert (select status='in_delivery' from public.store_orders where id='20000000-0000-4000-8000-000000000006');
  assert not exists(select 1 from public.admin_audit_logs where metadata->>'requestKey'='70000000-0000-4000-8000-000000000006');
end $$;
drop trigger fail_late_order_reversal on public.store_orders;
drop function public.fail_late_order_reversal();

set role authenticated;
do $$ begin
  assert not has_function_privilege(current_user,'public.reverse_dispatched_store_order_v1(uuid,uuid,integer,text,uuid,uuid,text)','execute');
end $$;
reset role;
set role anon;
do $$ begin
  assert not has_function_privilege(current_user,'public.reverse_dispatched_store_order_v1(uuid,uuid,integer,text,uuid,uuid,text)','execute');
end $$;
reset role;

\set ON_ERROR_STOP off
\ir 2026-12-13-post-dispatch-order-reversal.down.sql
\set ON_ERROR_STOP on
do $$ begin assert to_regprocedure('public.reverse_dispatched_store_order_v1(uuid,uuid,integer,text,uuid,uuid,text)') is not null; end $$;
delete from public.admin_audit_logs where action='dispatched_store_order_reversed';
\ir 2026-12-13-post-dispatch-order-reversal.down.sql
do $$ begin assert to_regprocedure('public.reverse_dispatched_store_order_v1(uuid,uuid,integer,text,uuid,uuid,text)') is null; end $$;
select 'post_dispatch_order_reversal_pg17_pass' as result;
