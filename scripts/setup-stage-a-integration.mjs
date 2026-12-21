import assert from 'node:assert/strict';
import { readFileSync, appendFileSync } from 'node:fs';
import { Client } from 'pg';
import { randomBytes } from 'node:crypto';

assert.equal(process.env.STAGE_A_INTEGRATION, 'isolated');
assert.equal(process.env.PGHOST, '127.0.0.1');
assert.equal(process.env.PGDATABASE, 'maju_stage_a_integration');
const db = new Client();
await db.connect();
try {
  const version = Number((await db.query('show server_version_num')).rows[0].server_version_num);
  assert(version >= 170000 && version < 180000, 'Disposable PG17 required');
  await db.query(`do $$ begin create role anon; exception when duplicate_object then null; end $$;
    do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
    do $$ begin create role service_role bypassrls; exception when duplicate_object then null; end $$;
    create schema if not exists extensions;`);
  const sql = path => readFileSync(path, 'utf8');
  await db.query(sql('supabase/schema.sql'));
  await db.query(sql('supabase/migrations/20260818_business_permit_leads.sql'));
  await db.query('create unique index stage_a_business_permit_leads_scope on public.business_permit_leads(company_id,id)');
  // Reuse only the canonical tables needed by the order contracts.
  const catalog = sql('supabase/migrations/20261009012401_sales_quote_operations.sql');
  for (const table of ['product_catalog', 'sales_quotes', 'sales_quote_items']) {
    const start = catalog.indexOf(`create table if not exists public.${table} (`);
    const end = catalog.indexOf('\n);', start);
    assert(start >= 0 && end > start);
    await db.query(catalog.slice(start, end + 4));
  }
  await db.query('create unique index stage_a_customer_scope on public.normalized_customers(company_id,id)');
  for (const path of [
    'supabase/migrations/20261015132054_quote_product_mapping.sql',
    'supabase/migrations/20261015183000_product_management_phase_a.sql',
    'docs/sql-drafts/20261102-WO-03-product-catalog-schema.sql',
    'docs/sql-drafts/20261030-pricing-p0.sql',
    'docs/sql-drafts/20261030-pricing-p1.sql',
    'docs/db-approval/20261104_purchase_receipt_lines.sql',
    'docs/sql-drafts/20261105-purchase-receipt-corrections.sql',
    'docs/sql-drafts/20261107-purchase-cost-date-v2.sql',
    'docs/sql-drafts/20261108-purchase-history-only-no-recalc.sql',
    'docs/sql-drafts/2026-11-18-cx89-purchase-history-edits.sql',
    'docs/sql-drafts/2026-12-11-P1-purchase-import-recovery.sql'
  ]) await db.query(sql(path));
  // Phase A supplies the product tables. Add the ERP foreign-key prerequisites to this disposable schema.
  await db.query(`create table if not exists public.delivery_territories(company_id uuid not null,id uuid not null);
    alter table public.delivery_territories add constraint stage_a_erp_territory_scope unique(company_id,id);
    alter table public.company_members add constraint stage_a_erp_member_scope unique(company_id,id);
    alter table public.product_catalog add constraint stage_a_erp_catalog_scope unique(company_id,id);
    alter table public.product_suppliers add constraint stage_a_erp_supplier_scope unique(company_id,id);
    alter table public.supplier_products add constraint stage_a_erp_supplier_product_scope unique(company_id,id)`);
  for (const path of [
    'supabase/migrations/20261016190000_erp_phase_1_documents_ledger.sql',
    'supabase/migrations/20261016200000_erp_phase_1b_v2.sql',
    'supabase/migrations/20261016202000_inventory_phase_1.sql'
  ]) await db.query(sql(path));
  await db.query(`alter table public.normalized_customers
    add column if not exists delivery_territory_id uuid,
    add column if not exists delivery_vehicle text`);
  for (const path of [
    'supabase/migrations/20261016090000_quote_acceptance_price_agreements.sql',
    'supabase/migrations/20261102114602_pricing_p2_store_ordering.sql',
    'supabase/migrations/20261102124354_s2_sales_to_order_acceptance_20261102.sql',
    'docs/sql-drafts/2026-11-16-CX-38-order-sale-documents.sql',
    'docs/sql-drafts/2026-11-17-CX-62-order-receipt.sql'
  ]) await db.query(sql(path));
  await db.query(`alter table public.store_orders
    add column if not exists shipped_at timestamptz,
    add column if not exists sale_document_id uuid,
    add column if not exists needs_reconfirm boolean not null default false;
    alter table public.store_order_lines
      add column if not exists line_memo text,
      add column if not exists memo_tags text[];
    alter table public.store_orders add constraint store_orders_sale_document_fk
      foreign key(company_id,sale_document_id) references public.business_documents(company_id,id) on delete restrict;
    alter table public.store_order_customer_rules add column if not exists payment_due_rule text;`);
  await db.query(sql('docs/sql-drafts/20261212-payment-due-snapshot.sql'));
  await db.query(sql('docs/sql-drafts/2026-11-18-CX-66-order-dispatch.sql'));
  await db.query(sql('docs/sql-drafts/2026-12-22-CX-66-order-dispatch-metadata.sql'));
  await db.query(`alter table public.app_users add column if not exists password_hash text;
    create table if not exists public.auth_credentials(id text primary key,admin_email text,admin_password text,
      customer_email text,customer_password text,customer_company_id uuid,updated_at timestamptz default now());
    create table if not exists public.login_throttle_attempts(identifier text primary key,failures integer not null default 0,
      first_failure_at timestamptz not null default now(),locked_until timestamptz);
    create table public.stage_a_failure_control(company_id uuid primary key,fail_recalculation boolean not null default false,fail_receipts boolean not null default false);
    create function public.stage_a_fail_recalculation() returns trigger language plpgsql as $$ begin
      if exists(select 1 from public.stage_a_failure_control where company_id=new.company_id and fail_recalculation)
      then raise exception 'stage_a_isolated_recalculation_failure'; end if;
      return new;
    end $$;
    create trigger stage_a_failure before update on public.pricing_items for each row execute function public.stage_a_fail_recalculation();
    create function public.stage_a_fail_receipts() returns trigger language plpgsql as $$ begin
      if exists(select 1 from public.stage_a_failure_control where company_id=new.company_id and fail_receipts)
      then raise exception 'stage_a_isolated_receipt_failure'; end if;
      return new;
    end $$;
    create trigger stage_a_receipt_failure before insert on public.purchase_receipt_lines for each row execute function public.stage_a_fail_receipts();
    grant usage on schema public to service_role;
    grant all on all tables in schema public to service_role;
    grant usage,select on all sequences in schema public to service_role;
    notify pgrst, 'reload schema';`);
  assert(process.env.GITHUB_ENV, 'Use only in the isolated CI job');
  for (const name of ['STAGE_A_OWNER_PASSWORD', 'STAGE_A_ADMIN_PASSWORD', 'STAGE_A_SESSION_SECRET', 'PGRST_JWT_SECRET']) {
    const value = randomBytes(32).toString('hex');
    process.stdout.write(`::add-mask::${value}\n`);
    appendFileSync(process.env.GITHUB_ENV, `${name}=${value}\n`);
  }
  // 한국 '오늘'(앱이 날짜 없는 줄을 kstToday로 저장 — #780). UTC로 구하면 한국 00~09시에 하루 어긋난다. shortcut: mjs라 TS 함수를 못 불러 +9h를 직접 계산, kst-date를 JS로도 쓰게 되면 교체.
  appendFileSync(process.env.GITHUB_ENV, `STAGE_A_TEST_DATE=${new Date(Date.now() + 9 * 3600_000).toISOString().slice(0,10)}\n`);
  console.log(JSON.stringify({ pgMajor: 17, canonicalContractsLoaded: true, operatingDatabase: false }));
} finally { await db.end(); }
