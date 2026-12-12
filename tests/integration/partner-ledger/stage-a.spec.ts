import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Client } from "pg";

const company = "00000000-0000-4000-8000-000000000041";
const otherCompany = "00000000-0000-4000-8000-000000000042";
const email = "ci-ledger-owner@example.test";
const rest = "http://127.0.0.1:3001";
const app = "http://127.0.0.1:3102";
const date = "2026-12-03";
const previousDate = "2026-12-02";

test("Stage A real PG17 allocation ledger GET preserves remaining balance and company scope", async ({ request }) => {
  expect(process.env.STAGE_A_INTEGRATION).toBe("isolated");
  expect(process.env.PGHOST).toBe("127.0.0.1");
  expect(process.env.PGPORT).toBe("5432");
  expect(process.env.PGDATABASE).toBe("maju_stage_a_integration");
  expect(process.env.SUPABASE_URL).toBe(rest);
  const password = process.env.STAGE_A_OWNER_PASSWORD;
  const secret = process.env.PGRST_JWT_SECRET;
  const sessionSecret = process.env.STAGE_A_SESSION_SECRET;
  if (!password || !secret || !sessionSecret) throw new Error("Stage A test credentials are required.");

  const customer = randomUUID();
  const otherCustomer = randomUUID();
  const document = randomUUID();
  const otherDocument = randomUUID();
  const receipt = randomUUID();
  const db = new Client();
  await db.connect();
  try {
    const { rows: [database] } = await db.query("select current_database() as name, current_setting('server_version_num')::int / 10000 as major");
    expect(database).toEqual({ name: "maju_stage_a_integration", major: 17 });
    await db.query(readFileSync("supabase/migrations/20261014134953_phase1_delivery_territories.sql", "utf8"));
    await db.query("create unique index if not exists stage_a_ledger_member_scope on public.company_members(company_id, id)");
    await db.query(readFileSync("supabase/migrations/20261016190000_erp_phase_1_documents_ledger.sql", "utf8"));
    await db.query(readFileSync("docs/sql-drafts/2026-11-17-CX-64-document-cancellation-guards.sql", "utf8"));
    await db.query("insert into public.companies(id, name) values($1, 'Stage A Ledger'), ($2, 'Stage A Other Ledger')", [company, otherCompany]);
    await db.query(`
      with imports as (
        insert into public.customer_imports(company_id) values($1), ($2) returning id, company_id
      )
      insert into public.normalized_customers(id, company_id, import_id, customer_name, normalized_key)
      select case when imports.company_id = $1 then $3::uuid else $4::uuid end,
        imports.company_id, imports.id, 'Synthetic Ledger Partner', 'stage-a-ledger'
      from imports`, [company, otherCompany, customer, otherCustomer]);
    await db.query(`
      insert into public.business_documents(id, company_id, document_type, document_number, document_date, status,
        customer_id, partner_name_snapshot, exempt_supply_amount, total_amount, created_by_name)
      values($1, $2, 'sale', 'STAGE-A-LEDGER', $7, 'confirmed', $3, 'Synthetic', 6600, 6600, 'Fixture'),
            ($4, $5, 'sale', 'STAGE-A-LEDGER-OTHER', $7, 'confirmed', $6, 'Synthetic', 9999, 9999, 'Fixture')`,
      [document, company, customer, otherDocument, otherCompany, otherCustomer, previousDate]);
    await db.query(`
      insert into public.partner_ledger_entries(id, company_id, partner_type, customer_id, entry_date,
        entry_type, amount, payment_method, source_document_id, idempotency_key, created_by_name)
      values(gen_random_uuid(), $1, 'customer', $2, $5, 'sale', 6600, null, $3, 'fixture-sale', 'Fixture'),
            ($4, $1, 'customer', $2, $6, 'receipt', -2000, 'card', null, 'fixture-receipt', 'Fixture'),
            (gen_random_uuid(), $7, 'customer', $8, $5, 'sale', 9999, null, $9, 'fixture-other-sale', 'Fixture')`,
      [company, customer, document, receipt, previousDate, date, otherCompany, otherCustomer, otherDocument]);
    await db.query(`
      insert into public.business_document_payment_allocations(company_id, document_id, ledger_entry_id, allocated_amount, created_by_name)
      values($1, $2, $3, 2000, 'Fixture')`, [company, document, receipt]);
    await db.query(`
      insert into public.auth_credentials(id, customer_email, customer_password, customer_company_id)
      values('stage-a-ledger-owner', $1, $2, $3)`, [email, password, company]);
    await db.query("notify pgrst, 'reload schema'");
  } finally {
    await db.end();
  }

  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const claims = encode({ alg: "HS256", typ: "JWT" }) + "." + encode({ role: "service_role", exp: Math.floor(Date.now() / 1000) + 300 });
  const key = claims + "." + createHmac("sha256", secret).update(claims).digest("base64url");
  // Reuse the Stage A gateway and build. The second app process scopes these flags to this fixture only.
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "3102"], {
    stdio: "ignore",
    env: {
      ...process.env,
      ADMIN_SESSION_SECRET: sessionSecret,
      SUPABASE_SERVICE_ROLE_KEY: key,
      CUSTOMER_EMAIL: email,
      CUSTOMER_PASSWORD: password,
      CUSTOMER_COMPANY_ID: company,
      CI_LAYOUT_FIXTURES: "disabled",
      ACCOUNT_LOGIN_V2_ENABLED: "false",
      FEATURE_ACCOUNT_LOGIN_V2: "false",
      FEATURE_PARTNER_PAYMENTS: "false",
      FEATURE_PARTNER_PAYMENTS_COMPANY_IDS: company,
      FEATURE_PARTNER_PAYMENT_ALLOCATION: "false",
      FEATURE_PARTNER_PAYMENT_ALLOCATION_COMPANY_IDS: company,
    },
  });
  try {
    const endpoint = (partnerId: string) => app + "/api/partner-ledger?" + new URLSearchParams({
      partnerType: "customer", partnerId, dateFrom: date, dateTo: date,
    });
    await expect.poll(async () => {
      const response = await request.get(endpoint(customer), { timeout: 1000 }).catch(() => null);
      return response?.status();
    }).toBe(401);
    const aggregate = await request.get(rest + "/rest/v1/business_document_payment_allocations?select=allocated_amount.sum()", {
      headers: { Authorization: "Bearer " + key },
    });
    expect((await aggregate.json()).code).toBe("PGRST123");

    const login = await request.post(app + "/api/customer/login", { data: { email, password } });
    expect(login.status()).toBe(200);
    const result = await request.get(endpoint(customer));
    expect(result.status()).toBe(200);
    const ledger = await result.json();
    expect(ledger).toMatchObject({
      paymentEnabled: true, paymentAllocationEnabled: true, openingBalance: 6600, closingBalance: 4600,
      documents: [{ id: document, total_amount: 6600, allocated_amount: 2000, remaining_amount: 4600 }],
      entries: [{ id: receipt, amount: -2000, runningBalance: 4600, payment_allocations: [{ document_id: document, allocated_amount: 2000 }] }],
    });
    expect(ledger.documents).toHaveLength(1);
    expect(ledger.entries).toHaveLength(1);

    const crossCompany = await request.get(endpoint(otherCustomer) + "&companyId=" + otherCompany);
    expect(crossCompany.status()).toBe(200);
    expect(await crossCompany.json()).toMatchObject({ documents: [], entries: [], openingBalance: 0, closingBalance: 0 });
  } finally {
    server.kill();
  }
});

