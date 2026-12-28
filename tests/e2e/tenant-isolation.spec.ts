import { safeGet, safePost, safeGoto } from "./fixtures/tenant-isolation-transport";
import { expect, test } from "@playwright/test";
import { authenticate, createTenantApp, filterRows, onlyA, publicToken, quoteId, sharedId, storeToken, syntheticRows, tenantA, tenantB } from "./fixtures/tenant-isolation";

// Real Next routes, real signed-cookie verification, membership and company
// selection. Only the database transport is synthetic. No page.route API mocks.
test.describe("existing tenant boundary matrix", () => {
let app: Awaited<ReturnType<typeof createTenantApp>>;
test.beforeAll(async () => {
  test.setTimeout(600_000);
  app = await createTenantApp();
  await expect.poll(async () => {
    if (app.processHandle.exitCode !== null) throw new Error("Synthetic app failed to start");
    return fetch(`${app.origin}/store`, { signal: AbortSignal.timeout(10_000) }).then(async r => { await r.arrayBuffer(); return r.status; }).catch(() => 0);
  }, { timeout: 180_000, intervals: [1000, 2000] }).toBe(200);
  // Separate cold compilation from authenticated isolation assertions.
  for (const [route, status] of [["/api/leads/permits", 401], ["/api/customers", 401], ["/api/public/store-inquiries", 401], ["/api/pricing-store-links", 401], ["/api/pricing-documents", 401], ["/api/pricing-documents/public", 405], ["/api/storefront", 405], ["/orders", 200]] as const) {
    console.info(`[CX-S1 prepare] ${route}`);
    const warmed = await fetch(app.origin + route, { redirect: "manual", signal: AbortSignal.timeout(120_000) });
    const warmBody = await warmed.text();
    if (route === "/orders") {
      expect([200, 307]).toContain(warmed.status);
      expect((warmed.headers.get("location") || warmBody).includes("/dashboard/login")).toBe(true);
    } else expect(warmed.status).toBe(status);
    console.info(`[CX-S1 prepared] ${route}: ${warmed.status}`);
  }
});
test.afterEach(async ({ browserName }, info) => {
  if (info.status !== info.expectedStatus) { console.info("[CX-S1 server failure]", JSON.stringify(app.safeDiagnostics)); await info.attach("synthetic-server-diagnostics", { body: JSON.stringify({ browserName, trace: app.trace.map(row => ({ table: row.table, method: row.method, companyFilterPresent: new URLSearchParams(row.query).has("company_id"), rpcScoped: Boolean(row.rpcCompany) })), blockedWrites: app.blockedWrites }), contentType: "application/json" }); }
});
test.afterAll(async () => { await app?.close(); });

test("query fixture does not inject a tenant filter", () => {
  for (const table of ["business_permit_leads", "normalized_customers", "store_orders", "pricing_documents", "store_inquiries", "storefront_links"]) {
    const rows = syntheticRows()[table];
    const collision = filterRows(rows, new URLSearchParams({ id: `eq.${sharedId}` }));
    expect(new Set(collision.map(row => row.company_id))).toEqual(new Set([tenantA, tenantB]));
    expect(filterRows(rows, new URLSearchParams({ company_id: `eq.${tenantB}`, id: `eq.${sharedId}` })).every(row => row.company_id === tenantB)).toBe(true);
  }
});

test("real session signature and membership reject forged authentication", async ({ context, request }) => {
  const url = `${app.origin}/api/orders`;
  expect((await safeGet(request, url)).status()).toBe(401);
  await authenticate(context, app.origin, tenantB, { tamper: true });
  expect((await safeGet(context.request, url)).status()).toBe(401);
  await authenticate(context, app.origin, tenantB, { userCompany: tenantA });
  expect((await safeGet(context.request, url)).status()).toBe(401);
});

const areas = [
  { name: "lead", table: "business_permit_leads", url: "/api/leads/permits?includeOutsideSalesArea=true", detail: `leadId=${sharedId}`, foreign: `leadId=${onlyA}` },
  { name: "store", table: "normalized_customers", url: "/api/customers", detail: "", foreign: "" },
  { name: "order", table: "store_orders", url: "/api/orders?status=all&from=2099-01-01&to=2099-01-31&dateField=delivery", detail: `orderId=${sharedId}`, foreign: `orderId=${onlyA}` },
  { name: "sheet", table: "pricing_documents", url: "/api/pricing-documents", detail: `action=versions&id=${sharedId}`, foreign: `action=versions&id=${onlyA}` },
  { name: "quote", table: "pricing_documents", url: "/api/pricing-documents", detail: `action=versions&id=${quoteId}`, foreign: `action=versions&id=${onlyA}` },
  { name: "inquiry", table: "store_inquiries", url: "/api/public/store-inquiries", detail: `id=${sharedId}`, foreign: `id=${onlyA}` },
  { name: "store-link", table: "storefront_links", url: "/api/pricing-store-links", detail: `linkId=${sharedId}`, foreign: `linkId=${onlyA}` },
] as const;
const query = (url: string, extra: string) => `${url}${url.includes("?") ? "&" : "?"}${extra}`;
for (const area of areas) test(`B session isolates ${area.name} list and direct read with colliding identifiers`, async ({ context }, info) => {
  test.setTimeout(180_000);
  await authenticate(context, app.origin, tenantB);
  const start = app.trace.length;
  const list = await safeGet(context.request, app.origin + query(area.url, `companyId=${tenantA}`));
  expect(list.status()).toBe(200);
  const text = await list.text();
  expect(text.includes("TENANT_A_")).toBe(false);
  if (area.name !== "store-link") expect(text.includes(`TENANT_B_${area.name}`)).toBe(true);
  else expect(text.includes("TENANT_B_")).toBe(true);
  const reads = app.trace.slice(start).filter(row => row.table === area.table);
  expect(reads.length).toBeGreaterThan(0);
  expect(reads.every(row => new URLSearchParams(row.query).get("company_id") === `eq.${tenantB}`)).toBe(true);
  if (area.detail) {
    const detail = await safeGet(context.request, app.origin + query(query(area.url, area.detail), `companyId=${tenantA}`));
    expect(detail.status()).toBe(200);
    expect((await detail.text()).includes("TENANT_A_")).toBe(false);
  }
  if (area.foreign) {
    const foreign = await safeGet(context.request, app.origin + query(area.url, area.foreign));
    expect((await foreign.text()).includes("TENANT_A_")).toBe(false);
    if (area.name === "lead") expect((await foreign.json()).leads.length).toBe(0);
    else expect(foreign.status()).not.toBe(200);
  }
  await info.attach("coverage-boundary", { body: JSON.stringify({ area: area.name, realServerAuth: true, realProductQuery: true, syntheticPostgrest: true, sqlRlsExecuted: false, browserUi: false }), contentType: "application/json" });
});

test("A QR and document tokens never acquire B store membership", async ({ context }) => {
  test.setTimeout(180_000);
  await authenticate(context, app.origin, tenantB);
  await authenticate(context, app.origin, tenantB, { store: true });
  const b = await safePost(context.request, `${app.origin}/api/pricing-documents/public`, { headers: { origin: app.origin }, data: { token: publicToken(tenantB) } });
  expect(b.status()).toBe(200);
  const publicB = await b.json();
  expect(JSON.stringify(publicB).includes("TENANT_B_sheet")).toBe(true);
  expect(publicB.orderEntry?.available).toBe(true);
  expect(publicB.orderEntry?.member).toBe(true);
  const a = await safePost(context.request, `${app.origin}/api/pricing-documents/public`, { headers: { origin: app.origin }, data: { token: publicToken(tenantA) } });
  expect(a.status()).toBe(200);
  const publicA = await a.json();
  expect(JSON.stringify(publicA).includes("TENANT_A_sheet")).toBe(true);
  expect(JSON.stringify(publicA).includes("TENANT_B_")).toBe(false);
  expect(publicA.orderEntry?.member).not.toBe(true);
  for (const company of [tenantA, tenantB]) {
    const storefront = await safePost(context.request, `${app.origin}/api/storefront`, { headers: { origin: app.origin }, data: { token: storeToken(company) } });
    expect(storefront.status()).toBe(200);
    const front = await storefront.json();
    expect(front.store.customerName).toBe(`${company === tenantA ? "TENANT_A" : "TENANT_B"}_store`);
    if (company === tenantA) expect(front.memberLogin?.companyId).toBe(tenantA);
    else expect(front.memberLogin).toBeUndefined();
  }
  expect(app.blockedWrites).toEqual([]);
});

test("company QR redirect retains the token issuer under a B session", async ({ context }) => {
  test.setTimeout(180_000);
  await authenticate(context, app.origin, tenantB);
  for (const company of [tenantA, tenantB]) {
    const qr = await safeGet(context.request, `${app.origin}/c/${company === tenantA ? "synthetic-a" : "synthetic-b"}`, { maxRedirects: 0 });
    expect(qr.status()).toBe(302);
    const target = new URL(qr.headers().location);
    expect(target.pathname).toBe("/pricing-document");
    expect(target.hash === `#${publicToken(company)}`).toBe(true);
  }
  expect(app.blockedWrites).toEqual([]);
});

test("B direct order URL renders B's colliding order through the real UI", async ({ page, context }) => {
  test.setTimeout(180_000);
  await authenticate(context, app.origin, tenantB);
  await safeGoto(page, `${app.origin}/orders?orderId=${sharedId}&companyId=${tenantA}`);
  await expect(page.getByRole("dialog")).toContainText("TENANT_B_store", { timeout: 60_000 });
  await expect(page.getByRole("dialog")).toContainText("TENANT_B_product", { timeout: 60_000 });
  expect((await page.locator("body").innerText()).includes("TENANT_A_")).toBe(false);
  expect(app.blockedWrites).toEqual([]);
});

test("A public token rejects client-supplied B binding fields before persistence", async ({ context }) => {
  test.setTimeout(180_000);
  await authenticate(context, app.origin, tenantB);
  const start = app.trace.length;
  for (const location of ["body", "query"]) {
    const url = `${app.origin}/api/pricing-documents/order-intent${location === "query" ? `?companyId=${tenantB}` : ""}`;
    const response = await safePost(context.request, url, { headers: { origin: app.origin },
      data: { token: publicToken(tenantA), ...(location === "body" ? { companyId: tenantB } : {}) } });
    expect(response.status()).toBe(404);
  }
  // Previous page notification reads may finish after its context closes.
  // A rejected binding must never reach document resolution or onboarding.
  expect(app.trace.slice(start).filter(row => /pricing_document|store_owner|store_account|onboarding/.test(row.table)).length).toBe(0);
  expect(app.blockedWrites).toEqual([]);
});

const screens = [
  { name: "lead and inquiry", url: `/dashboard?routeMode=leads&lead=${sharedId}&companyId=${tenantA}`, markers: ["TENANT_B_lead", "TENANT_B_inquiry"] },
  { name: "store", url: `/crm/timeline?customerId=${sharedId}&companyId=${tenantA}`, markers: ["TENANT_B_store"] },
  { name: "sheet and quote", url: `/revenue/pricing/documents?companyId=${tenantA}`, markers: ["TENANT_B_sheet", "TENANT_B_quote"] },
  { name: "QR and store-link", url: `/revenue/pricing/links?companyId=${tenantA}`, markers: ["TENANT_B_sheet"] },
];
for (const screen of screens) test(`B direct screen isolates ${screen.name}`, async ({ page, context }, info) => {
  test.setTimeout(240_000);
  await authenticate(context, app.origin, tenantB);
  await context.route(url => url.origin !== app.origin, route => route.abort());
  const responses: Array<{ path: string; status: number; html?: boolean; moduleResolution?: boolean; nextError?: boolean }> = [];
  const runtimeErrors: string[] = [];
  page.on("pageerror", error => runtimeErrors.push(error.name));
  page.on("response", async response => {
    const url = new URL(response.url());
    if (url.origin !== app.origin || !url.pathname.startsWith("/api/")) return;
    const row = { path: url.pathname.replace(/[0-9a-f-]{36}/gi, "[synthetic-id]"), status: response.status() } as typeof responses[number];
    responses.push(row);
    if (response.status() >= 500) {
      const body = await response.text().catch(() => "");
      row.html = response.headers()["content-type"]?.includes("text/html");
      row.moduleResolution = /Module not found|Can.t resolve|Cannot find module/.test(body);
      row.nextError = /__next_error__|__NEXT_DATA__/.test(body);
    }
  });
  try {
  if (screen.name === "lead and inquiry") {
    const control = await safeGet(context.request, app.origin + "/api/leads/permits?workflow=new&leadId=" + sharedId);
    expect(control.status()).toBe(200);
    const content = await control.text();
    expect(content.includes("TENANT_B_lead")).toBe(true);
    expect(content.includes("TENANT_A_")).toBe(false);
    console.info("[CX-S1 new-lead server control]", JSON.stringify({ status: 200, BVisible: true, AVisible: false }));
  }
  await safeGoto(page, app.origin + screen.url, { timeout: 120_000 });
  for (const marker of screen.markers) await expect(page.getByText(marker, { exact: false }).filter({ visible: true }).first()).toBeVisible({ timeout: 60_000 });
  expect((await page.locator("body").innerText()).includes("TENANT_A_")).toBe(false);
  expect(app.blockedWrites).toEqual([]);
  await info.attach("synthetic-B-screen", { body: JSON.stringify({ screen: screen.name, BVisible: true, AVisible: false }), contentType: "application/json" });
  } finally { console.info("[CX-S1 screen HTTP]", JSON.stringify({ screen: screen.name, responses, runtimeErrors })); }
});

test("public A QR stays with A while B QR remains a positive browser control", async ({ page, context }) => {
  test.setTimeout(240_000);
  await context.route(url => url.origin !== app.origin, route => route.abort());
  await authenticate(context, app.origin, tenantB);
  await authenticate(context, app.origin, tenantB, { store: true });
  for (const [company, expected, forbidden] of [[tenantA, "TENANT_A_sheet", "TENANT_B_"], [tenantB, "TENANT_B_sheet", "TENANT_A_"]]) {
    await safeGoto(page, `${app.origin}/c/${company === tenantA ? "synthetic-a" : "synthetic-b"}`, { timeout: 120_000 });
    expect(new URL(page.url()).pathname).toBe("/pricing-document");
    expect(new URL(page.url()).hash === `#${publicToken(company)}`).toBe(true);
    await expect(page.getByText(expected, { exact: false }).first()).toBeVisible({ timeout: 60_000 });
    expect((await page.locator("body").innerText()).includes(forbidden)).toBe(false);
  }
  expect(app.blockedWrites).toEqual([]);
});

test("actual company QR GET handler preserves the issuer with a B cookie", async ({ context }, info) => {
  test.setTimeout(180_000);
  await authenticate(context, app.origin, tenantB);
  const cookie = (await context.cookies(app.origin)).filter(row => row.name === "maju_customer_session").map(row => `${row.name}=${row.value}`).join("; ");
  const start = app.trace.length;
  const a = await app.qrHandler("synthetic-a", cookie);
  console.info("[CX-S1 QR stages]", JSON.stringify(app.trace.slice(start).map(row => ({ table: row.table, method: row.method }))));
  const b = await app.qrHandler("synthetic-b", cookie);
  expect(a).toEqual({ status: 302, pathname: "/pricing-document", issuer: "A" });
  expect(b).toEqual({ status: 302, pathname: "/pricing-document", issuer: "B" });
  expect(app.blockedWrites).toEqual([]);
  await info.attach("actual-handler-safe-summary", { body: JSON.stringify({ a, b, nextRoutingExecuted: false, browserExecuted: false, syntheticStore: true }), contentType: "application/json" });
});


test("admin feature profile GET and POST reject tenant sessions without side effects", async ({ context }, info) => {
  const endpoint = app.origin + "/api/admin/companies/feature-profile";
  for (const signedIn of [false, true]) {
    await context.clearCookies();
    if (signedIn) await authenticate(context, app.origin, tenantB);
    const before = app.profileDigest(), start = app.trace.length;
    for (const company of [tenantA, tenantB]) {
      const read = await safeGet(context.request, endpoint + "?companyId=" + company);
      expect([401, 403]).toContain(read.status());
      const write = await safePost(context.request, endpoint, { data: { companyId: company, groups: ["delivery"], isReference: false } });
      expect([401, 403]).toContain(write.status());
    }
    expect(app.profileDigest() === before).toBe(true);
    expect(app.trace.slice(start).filter(row => ["company_feature_profiles", "admin_audit_logs"].includes(row.table) && !["GET", "HEAD"].includes(row.method)).length).toBe(0);
  }
  await context.clearCookies();
  await authenticate(context, app.origin, tenantB, { admin: true });
  const read = await safeGet(context.request, endpoint + "?companyId=" + tenantB);
  expect(read.status()).toBe(200);
  expect((await read.json()).groups).toEqual(["store"]);
  const write = await safePost(context.request, endpoint, { data: { companyId: tenantB, groups: ["sales"], isReference: false } });
  expect(write.status()).toBe(200);
  expect((await write.json()).ok).toBe(true);
  expect((await (await safeGet(context.request, endpoint + "?companyId=" + tenantB)).json()).groups).toEqual(["sales"]);
  expect((await (await safeGet(context.request, endpoint + "?companyId=" + tenantA)).json()).groups).toEqual(["pricing"]);
  expect(app.trace.filter(row => row.table === "admin_audit_logs" && row.method === "POST").length).toBe(1);
  expect(app.blockedWrites).toEqual([]);
  await info.attach("admin-synthetic-boundary", { body: JSON.stringify({ tenantDenied: true, anonymousDenied: true, deniedWrites: 0, adminGet: 200, adminPost: 200, syntheticPersistenceOnly: true, operatingWrites: 0 }), contentType: "application/json" });
});
});

test.describe("single account workspace switch", () => {
  let app: Awaited<ReturnType<typeof createTenantApp>>;

  test.beforeAll(async () => {
    test.setTimeout(300_000);
    app = await createTenantApp({ multiCompanyAccount: true });
    // Prepare only the new customer action. Do not run the earlier blocked suite.
    await expect.poll(async () => {
      if (app.processHandle.exitCode !== null) throw new Error("Synthetic app failed to start");
      return fetch(app.origin + "/api/customer/workspaces", { signal: AbortSignal.timeout(10_000) })
        .then(async response => { await response.arrayBuffer(); return response.status; }).catch(() => 0);
    }, { timeout: 180_000, intervals: [1000, 2000] }).toBe(401);
    for (const route of ["/api/orders", "/api/leads/permits", "/api/pricing-documents"]) {
      const read = await fetch(app.origin + route, { signal: AbortSignal.timeout(120_000) });
      await read.arrayBuffer();
      expect(read.status).toBe(401);
    }
    expect(app.referenceOnlyBaseline).toBe(true);
  });

  test.afterAll(async () => { await app?.close(); });

  test("post-Kakao synthetic account selects B in the real workspaces UI without A data", async ({ page, context }, info) => {
    test.setTimeout(300_000);
    const check = expect.configure({ timeout: 60_000 });
    // Existing approved synthetic post-login session only. The application issues
    // the replacement session through its normal workspace selection action.
    await authenticate(context, app.origin, tenantA);
    await context.route(url => url.origin !== app.origin, route => route.abort());
    const viewResults: Array<{ domain: string; bVisible: boolean; aVisible: boolean; apiStatus?: number; apiB?: boolean; apiA?: boolean }> = [];
    const network: Array<{ path: string; status?: number; error?: string }> = [];
    page.on("response", response => { const url = new URL(response.url()); if (url.origin === app.origin && url.pathname.startsWith("/api/")) network.push({ path: url.pathname.replace(/[0-9a-f-]{36}/gi, "[synthetic-id]"), status: response.status() }); });
    page.on("requestfailed", request => { const url = new URL(request.url()); if (url.origin === app.origin && url.pathname.startsWith("/api/")) { const reason = request.failure()?.errorText || ""; network.push({ path: url.pathname.replace(/[0-9a-f-]{36}/gi, "[synthetic-id]"), error: /^net::ERR_[A-Z_]+$/.test(reason) ? reason : "request_failed" }); } });
    const orderPath = "/orders?orderId=" + sharedId;
    let switchRequests = 0;
    page.on("request", request => {
      if (new URL(request.url()).pathname === "/api/customer/workspaces" && request.method() === "POST") switchRequests += 1;
    });

    await safeGoto(page, app.origin + orderPath);
    await check(page.getByRole("dialog")).toContainText("TENANT_A_store", { timeout: 60_000 });
    await check(page.getByRole("dialog")).toContainText("TENANT_A_product");
    check((await page.locator("body").innerText()).includes("TENANT_B_")).toBe(false);

    console.info("[CX-S1 switch] A detail verified");
    await page.getByRole("dialog").getByRole("button", { name: "닫기", exact: true }).click({ timeout: 15_000 });
    await check(page.getByRole("dialog")).toBeHidden();
    await page.getByRole("link", { name: "작업공간 전환", exact: true }).filter({ visible: true }).first().click({ timeout: 15_000 });
    await check.poll(() => new URL(page.url()).pathname, { timeout: 60_000 }).toBe("/workspaces");
    await check(page.getByRole("heading", { name: "회사 선택", exact: true })).toBeVisible();
    await check(page.getByText("TENANT_A_company", { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await check(page.getByText("TENANT_B_company", { exact: true }).filter({ visible: true }).first()).toBeVisible();

    console.info("[CX-S1 switch] two workspace options verified");
    const bCard = page.locator("div.grid").filter({ has: page.getByText("TENANT_B_company", { exact: true }) });
    const selected = page.waitForResponse(response =>
      new URL(response.url()).pathname === "/api/customer/workspaces" && response.request().method() === "POST");
    await bCard.getByRole("button", { name: "열기", exact: true }).click();
    const switched = await selected;
    check(switched.status()).toBe(200);

    await check.poll(() => new URL(page.url()).pathname, { timeout: 60_000 }).toBe("/dashboard");
    await check(page.getByRole("heading", { name: "회사 선택", exact: true })).toBeHidden({ timeout: 60_000 });
    const currentWorkspace = await safeGet(context.request, app.origin + "/api/customer/workspaces");
    check(currentWorkspace.status()).toBe(200);
    const workspaceState = await currentWorkspace.json();
    check(workspaceState.currentCompanyId === tenantB).toBe(true);
    check(workspaceState.workspaces.length).toBe(2);
    await check(page.getByText("TENANT_B_company", { exact: true }).filter({ visible: true }).first()).toBeVisible();
    check((await page.locator("body").innerText()).includes("TENANT_A_")).toBe(false);

    // Same colliding order URL must now resolve under the selected B membership,
    // and must not retain the A detail previously displayed in this browser.
    await safeGoto(page, app.origin + orderPath);
    await check(page.getByRole("dialog")).toContainText("TENANT_B_store", { timeout: 60_000 });
    await check(page.getByRole("dialog")).toContainText("TENANT_B_product");
    check((await page.locator("body").innerText()).includes("TENANT_A_")).toBe(false);
    console.info("[CX-S1 switch] B state and order verified");
    viewResults.push({ domain: "orders", bVisible: true, aVisible: false }); // Hard assertions above passed.
    for (const screen of [
      { domain: "leads", path: "/leads?lead=" + sharedId, api: "/api/leads/permits?workflow=new&leadId=" + sharedId, marker: "TENANT_B_lead" },
      { domain: "pricing-documents", path: "/revenue/pricing/documents", api: "/api/pricing-documents", marker: "TENANT_B_sheet" },
    ]) {
      await safeGoto(page, app.origin + screen.path);
      const positive = page.getByText(screen.marker, { exact: false }).filter({ visible: true }).first();
      // Collect independent views; a soft assertion still fails the whole test.
      await check.soft(positive).toBeVisible({ timeout: 60_000 });
      const bVisible = await positive.isVisible();
      const aVisible = (await page.locator("body").innerText()).includes("TENANT_A_");
      check.soft(aVisible).toBe(false);
      const result: typeof viewResults[number] = { domain: screen.domain, bVisible, aVisible };
      if (!bVisible) {
        // Read-only diagnostics, never a substitute for the failed UI assertion.
        const response = await safeGet(context.request, app.origin + screen.api, { timeout: 10_000 }).catch(() => null);
        result.apiStatus = response?.status() || 0;
        const content = response ? await response.text() : "";
        result.apiB = content.includes(screen.marker); result.apiA = content.includes("TENANT_A_");
      }
      viewResults.push(result);
      console.info("[CX-S1 selected-company view]", JSON.stringify(result));
    }
    console.info("[CX-S1 selected-company network]", JSON.stringify(network));
    await info.attach("workspace-business-view-results", { body: JSON.stringify({ viewResults, network }), contentType: "application/json" });
    check(switchRequests).toBe(1);
    check(app.trace.filter(row => !["GET", "HEAD"].includes(row.method) && !row.table.startsWith("rpc/")).length).toBe(0);
    check(app.blockedWrites).toEqual([]);
    await info.attach("workspace-switch-safe-summary", {
      body: JSON.stringify({ oneSyntheticIdentity: true, referenceTenant: "A", inheritedTenant: "B", inheritedGroups: ["sales", "pricing", "store"], realWorkspaceUi: true, switchRequests: 1, allBusinessViewsPassed: viewResults.every(row => row.bVisible && !row.aVisible), verifiedDomains: viewResults.filter(row => row.bVisible && !row.aVisible).map(row => row.domain),
        previousAVisible: viewResults.some(row => row.aVisible), databaseMutations: 0, providerAuthenticationExecuted: false, operatingRequests: 0 }),
      contentType: "application/json",
    });
  });
});
