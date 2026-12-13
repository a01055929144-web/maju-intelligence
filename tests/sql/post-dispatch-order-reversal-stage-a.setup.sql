\set ON_ERROR_STOP on
\ir ../../docs/sql-drafts/2026-12-13-post-dispatch-order-reversal.pg17.fixture.sql

create table public.store_order_lines(
  id uuid primary key, order_id uuid not null, request_note text
);
create table public.delivery_route_stops(
  id uuid primary key, order_id uuid not null, assigned_driver_id uuid, status text not null
);
create table public.delivery_route_stop_photos(
  id uuid primary key, stop_id uuid not null, storage_path text not null
);
create table public.company_notifications(
  id uuid primary key, order_id uuid not null, kind text not null
);
create table public.customer_message_logs(
  id uuid primary key, order_id uuid not null, kind text not null
);

insert into public.store_order_lines values
  ('91000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','메모 1'),
  ('91000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000006','B 메모');
insert into public.delivery_route_stops values
  ('92000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','93000000-0000-4000-8000-000000000001','assigned'),
  ('92000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000006','93000000-0000-4000-8000-000000000001','assigned');
insert into public.delivery_route_stop_photos values
  ('94000000-0000-4000-8000-000000000001','92000000-0000-4000-8000-000000000001','synthetic/a.jpg');
insert into public.company_notifications values
  ('95000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','dispatch_ready');
insert into public.customer_message_logs values
  ('96000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','dispatch_ready');

insert into public.business_document_lines(
  company_id,document_id,sort_order,product_catalog_id,product_name_snapshot,
  unit_snapshot,tax_type_snapshot,quantity,unit_price
) values (
  '00000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000006',0,
  '80000000-0000-4000-8000-000000000001','합성 상품 B','BOX','taxable',3,1000
);
select public.apply_inventory_for_document(
  '00000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000006',
  '합성 대표','B 출고 seed'
);

create function public.stage_a_fail_order_reversal() returns trigger language plpgsql as $
begin
  if old.id='20000000-0000-4000-8000-000000000006' then
    raise exception 'stage_a_late_order_failure';
  end if;
  return new;
end $;
create trigger stage_a_fail_order_reversal before update on public.store_orders
for each row execute function public.stage_a_fail_order_reversal();

grant select on public.store_orders, public.business_documents, public.partner_ledger_entries,
  public.inventory_movements, public.inventory_document_positions, public.inventory_balances,
  public.admin_audit_logs, public.store_order_lines,
  public.delivery_route_stops, public.delivery_route_stop_photos,
  public.company_notifications, public.customer_message_logs to service_role;
notify pgrst, 'reload schema';
