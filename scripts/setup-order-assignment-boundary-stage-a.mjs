import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Client } from "pg";

assert.equal(process.env.STAGE_A_INTEGRATION, "isolated");
assert.equal(process.env.PGHOST, "127.0.0.1");
assert.equal(process.env.PGDATABASE, "maju_stage_a_integration");

const db = new Client();
await db.connect();
try {
  const sql = (path) => readFileSync(path, "utf8");
  await db.query(`create table public.route_plan_confirmations(
    id uuid primary key default gen_random_uuid(),
    company_id uuid not null references public.companies(id) on delete cascade,
    driver_name text not null,
    route_date date not null,
    customer_ids jsonb not null default '[]',
    confirmed_by text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique(company_id,driver_name,route_date)
  );
  create table public.store_orders(
    id uuid primary key,
    company_id uuid not null references public.companies(id) on delete cascade,
    customer_id uuid not null,
    delivery_date date not null,
    status text not null default 'received',
    revision integer not null default 1,
    unique(company_id,id),
    foreign key(company_id,customer_id) references public.normalized_customers(company_id,id) on delete restrict
  )`);
  await db.query(sql("docs/sql-drafts/2026-11-30-CX-162-delivery-route-import.sql"));
  await db.query(`
    create table public.delivery_route_stops(
      id uuid primary key default gen_random_uuid(),
      company_id uuid not null references public.companies(id) on delete cascade,
      route_date date not null,
      customer_id uuid not null,
      order_id uuid,
      document_id uuid,
      driver_name_snapshot text not null,
      status text not null default 'planned',
      foreign key(company_id,customer_id) references public.normalized_customers(company_id,id) on delete restrict,
      foreign key(company_id,order_id) references public.store_orders(company_id,id) on delete restrict,
      foreign key(company_id,document_id) references public.business_documents(company_id,id) on delete restrict
    );
    grant select,insert,update on public.delivery_route_stops to service_role;
    create function public.reverse_dispatched_store_order_v1(uuid,uuid,integer,text,uuid,uuid,text)
    returns jsonb language plpgsql security invoker set search_path='' as $dependency$
    begin raise exception 'stage_a_2062_dependency_not_exercised'; end $dependency$;
    grant execute on function public.reverse_dispatched_store_order_v1(uuid,uuid,integer,text,uuid,uuid,text) to service_role;
  `);
  await db.query(sql("docs/sql-drafts/2026-12-13-assignment-write-boundary.sql"));
  console.log(JSON.stringify({ pgMajor: 17, cx162Writer: true, cx2062DependencySeam: true, assignmentBoundary: true }));
} finally {
  await db.end();
}
