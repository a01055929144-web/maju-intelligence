\set ON_ERROR_STOP on
\ir ../../docs/sql-drafts/2026-12-13-post-dispatch-order-reversal.pg17.setup.sql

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

grant select on public.store_orders, public.business_documents, public.partner_ledger_entries,
  public.inventory_movements, public.admin_audit_logs, public.store_order_lines,
  public.delivery_route_stops, public.delivery_route_stop_photos,
  public.company_notifications, public.customer_message_logs to service_role;
notify pgrst, 'reload schema';
