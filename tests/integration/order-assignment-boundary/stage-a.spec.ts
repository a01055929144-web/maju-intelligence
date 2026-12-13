import { test, expect } from "@playwright/test";
import { createHmac } from "node:crypto";
import { Client } from "pg";

const company = "00000000-0000-4000-8000-000000000001";
const customer = "30000000-0000-4000-8000-000000000001";

test("manual confirmation reaches locked PostgREST writer and direct writes stay blocked", async ({ page }) => {
  const db = new Client();
  await db.connect();
  try {
    await db.query("truncate public.companies cascade");
    await db.query("insert into companies(id,name,owner_name,status) values($1,'CI Stage A','CI Owner','active')", [company]);
    await db.query("insert into customer_imports(id,company_id) values('31000000-0000-4000-8000-000000000001',$1)", [company]);
    await db.query(`insert into normalized_customers(id,company_id,import_id,customer_name,normalized_key)
      values($1,$2,'31000000-0000-4000-8000-000000000001','합성 매장','stage-a-assignment')`, [customer, company]);
    await db.query(`insert into auth_credentials(id,customer_email,customer_password,customer_company_id,admin_email,admin_password)
      values('maju-default','ci-owner@example.test',$2,$1,'ci-admin@example.test',$3)
      on conflict(id) do update set customer_password=excluded.customer_password,customer_company_id=excluded.customer_company_id`,
      [company, process.env.STAGE_A_OWNER_PASSWORD, process.env.STAGE_A_ADMIN_PASSWORD]);

    const secret = process.env.PGRST_JWT_SECRET!;
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const unsigned = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ role: "service_role", exp: Math.floor(Date.now() / 1000) + 600 })}`;
    const token = `${unsigned}.${createHmac("sha256", secret).update(unsigned).digest("base64url")}`;
    for (const table of ["delivery_route_stops", "route_plan_customer_assignments", "route_plan_confirmations"]) {
      const response = await fetch(`http://127.0.0.1:3002/${table}`, {
        method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: "{}"
      });
      expect([401, 403]).toContain(response.status);
    }
    const bypass = await fetch("http://127.0.0.1:3002/rpc/write_route_plan_confirmation", {
      method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ p_append: false, p_company_id: company, p_confirmed_by: "bypass", p_customer_ids: [customer], p_driver_name: "우회", p_route_date: new Date().toISOString().slice(0, 10) })
    });
    expect(bypass.status).toBeGreaterThanOrEqual(400);
    expect((await db.query("select count(*)::int count from route_plan_customer_assignments")).rows[0].count).toBe(0);
    console.log("assignment-boundary direct PostgREST writes blocked: 4");

    const login = await page.request.post("/api/customer/login", {
      data: { email: "ci-owner@example.test", password: process.env.STAGE_A_OWNER_PASSWORD }
    });
    expect(login.status()).toBe(200);
    const confirmed = await page.request.post("/api/routes/confirm-order", {
      data: { companyId: company, driverName: "합성 기사", customerIds: [customer] }
    });
    expect(confirmed.status()).toBe(200);
    expect((await db.query("select driver_name from route_plan_customer_assignments where company_id=$1 and customer_id=$2", [company, customer])).rows[0].driver_name)
      .toBe("합성 기사");
  } finally {
    await db.end();
  }
});
