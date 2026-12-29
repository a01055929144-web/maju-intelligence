import { expect, test } from "@playwright/test";
import { createHash, createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { copyFile, cp, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Only fabricated data. The real /store SSR/session/member branch is exercised;
// OAuth, PostgREST reads and order submission are isolated mocks, not live success.
const company = "00000000-0000-4000-8000-000000000001";
const account = "20000000-0000-4000-8000-000000000001";
const customer = "30000000-0000-4000-8000-000000000001";
const user = "40000000-0000-4000-8000-000000000001";
const link = "50000000-0000-4000-8000-000000000001";
const version = "60000000-0000-4000-8000-000000000001";
const sessionSecret = "cxr1-synthetic-session-not-for-production";
const linkSecret = "cxr1-synthetic-document-not-for-production";
const nonce = "0".repeat(32);
const token = `${link}.${nonce}.${createHmac("sha256", linkSecret).update(`store-link-v1:${link}:${nonce}`).digest("hex")}`;
const day = "2099-01-05";
let backend: Server, app: ChildProcess, origin: string;
let backendWrites = 0;
const unexpectedReads = new Set<string>();
const receipt = { id: "synthetic-r1-order", deliveryDate: day, status: "submitted", knownTotal: 2000,
  requestMemo: "", marketPricePending: false, submittedAt: "2099-01-01T00:00:00Z", revision: 1,
  lines: [{ product_id: "synthetic-onion", promotion_id: null, product_name: "합성 양파", quantity: 2,
    sales_unit: "봉", specification: "1kg", tax_type: "exempt", unit_price: 1000, total_amount: 2000 }] };

async function listen(server: Server) {
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Synthetic listener unavailable");
  return `http://127.0.0.1:${address.port}`;
}

test.describe("CX-R1 signed synthetic member through real store pages", () => {
  test.describe.configure({ mode: "serial" });
  test.beforeAll(async () => {
    test.setTimeout(240_000);
    backend = createServer((request, response) => {
      response.setHeader("content-type", "application/json");
      if (request.method !== "GET") { backendWrites++; response.writeHead(405).end("{}"); return; }
      const table = new URL(request.url!, "http://synthetic.invalid").pathname.split("/").pop()!;
      const rows: Record<string, unknown[]> = {
        app_users: [{ id: user }],
        store_account_members: [{ id: "synthetic-member", company_id: company, store_account_id: account,
          role: "owner", status: "active", store_accounts: { id: account, customer_id: customer } }],
        store_accounts: [{ id: account, customer_id: customer }],
        normalized_customers: [{ id: customer, customer_name: "합성 식당" }],
        companies: [{ name: "합성 유통", business_type: "농산" }],
        storefront_links: [{ id: link, token_nonce: nonce, token_hash: createHash("sha256").update(token).digest("hex"),
          document_version_id: version, expires_at: "2099-12-31T00:00:00Z", can_order: true }],
        pricing_document_versions: [{ id: version, content: { kind: "sheet", title: "합성 단가표", showPrice: true,
          validUntil: "2099-12-31", lines: [] } }],
        pricing_document_share_links: [], store_orders: [],
      };
      if (!(table in rows)) { unexpectedReads.add(table); response.writeHead(400).end("{}"); return; }
      response.end(JSON.stringify(rows[table]));
    });
    const backendOrigin = await listen(backend);
    const reservation = createServer();
    origin = await listen(reservation);
    await new Promise<void>(resolve => reservation.close(() => resolve()));
    const env: NodeJS.ProcessEnv = {};
    // Never inherit operating service credentials or feature rollouts.
    for (const key of ["PATH", "Path", "SystemRoot", "WINDIR", "TEMP", "TMP", "HOME", "USERPROFILE"])
      if (process.env[key]) env[key] = process.env[key];
    Object.assign(env, { NODE_ENV: "development", NEXT_TELEMETRY_DISABLED: "1", ADMIN_SESSION_SECRET: sessionSecret,
      SUPABASE_URL: backendOrigin, NEXT_PUBLIC_SUPABASE_URL: backendOrigin, SUPABASE_SERVICE_ROLE_KEY: "synthetic-only",
      STORE_MEMBER_SESSION_ENABLED: "true", FEATURE_STORE_MEMBER_SESSION_COMPANY_IDS: company,
      PRICE_SHEETS_ENABLED: "true", STORE_ORDERING_ENABLED: "true", STORE_LINK_SECRET: linkSecret, STORE_PUBLIC_BASE_URL: origin,
      FEATURE_PRICING_COMPANY_IDS: company, FEATURE_STORE_ORDERING_COMPANY_IDS: company,
      FEATURE_STORE_MOBILE_ORDER_PAGES_COMPANY_IDS: company, FEATURE_MOBILE_SHELL_V2_COMPANY_IDS: company,
      STORE_PUBLIC_TEST_MODE_ENABLED: "false" });
    // Next writes next-env/tsconfig during development. Keep those writes in an
    // ignored app root, with read-only source links, never in shared config.
    const root = process.cwd();
    const isolatedRoot = await mkdtemp(path.join(root, "test-results/cxr1-app-"));
    for (const directory of ["application", "domains", "lib", "public", "types", "styles", "node_modules"])
      if (existsSync(path.join(root, directory))) await symlink(path.join(root, directory), path.join(isolatedRoot, directory), "junction");
    for (const directory of ["app", "components"]) await cp(path.join(root, directory), path.join(isolatedRoot, directory), { recursive: true });
    const candidate = process.env.CXR1_CANDIDATE_SHA;
    if (candidate) {
      if (!/^[a-f0-9]{40}$/.test(candidate)) throw new Error("Expected a fixed synthetic candidate SHA");
      for (const file of ["app/store/page.tsx", "components/store-member-views.tsx", "components/store-portal.tsx"])
        await writeFile(path.join(isolatedRoot, file), execFileSync("git", ["show", `${candidate}:${file}`], { cwd: root }));
    }
    for (const file of ["package.json", "tsconfig.json", "next-env.d.ts", "next.config.mjs", "postcss.config.mjs", "tailwind.config.ts"])
      await copyFile(path.join(root, file), path.join(isolatedRoot, file));
    await writeFile(path.join(isolatedRoot, "next.config.mjs"), `import base from ${JSON.stringify(pathToFileURL(path.join(root, "next.config.mjs")).href)}; export default { ...base, devIndicators: false };`);
    const script = `const http=require('node:http');const next=require('next');const app=next({dev:true,hostname:'127.0.0.1',port:${new URL(origin).port}});app.prepare().then(()=>http.createServer(app.getRequestHandler()).listen(${new URL(origin).port},'127.0.0.1')).catch(e=>{console.error(e);process.exit(1)});`;
    app = spawn(process.execPath, ["-e", script], { cwd: isolatedRoot, env, stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    let startupError = "";
    app.stderr?.on("data", chunk => { startupError = (startupError + String(chunk)).slice(-2500); });
    await expect.poll(async () => {
      if (app.exitCode !== null) throw new Error(`Isolated application exited before readiness: ${startupError}`);
      return fetch(`${origin}/store`).then(response => response.status).catch(() => 0);
    }, { timeout: 180_000, intervals: [1000, 2000] }).toBe(200);
  });
  test.afterAll(async () => {
    app?.kill();
    if (backend) await new Promise<void>(resolve => backend.close(() => resolve()));
  });

  for (const width of [390, 1440]) test(`token login, member menus and one-click order receipt at ${width}px`, async ({ page, context }, info) => {
    test.setTimeout(240_000);
    page.setDefaultTimeout(30_000);
    page.setDefaultNavigationTimeout(120_000);
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date("2099-01-01T00:00:00Z"));
    let authenticated = false, authStarts = 0, submissions = 0;
    const submitted: unknown[] = [];
    const store = { source: "document", title: "합성 단가표", companyName: "합성 유통", customerName: "합성 식당",
      deliveryAddress: "합성 배송지", version: 1, validUntil: "2099-12-31", priceAvailable: true, canOrder: true,
      nextDeliveryDate: day, selectedDeliveryDate: day, deliveryDays: [{ date: day, ok: true }], notice: "", marketPriceNotice: "",
      policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "23:59", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 },
      lines: ["농산", "가공"].map((category, index) => ({ key: `${index ? "synthetic-tofu" : "synthetic-onion"}:`,
        productId: index ? "synthetic-tofu" : "synthetic-onion", promotionId: null, name: index ? "합성 두부" : "합성 양파",
        category, brand: "", spec: "1kg", unit: "봉", badge: "", taxType: "exempt", unitPrice: 1000,
        priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null })) };
    await context.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/api/auth/kakao/start") {
        expect(url.searchParams.get("storePortal") === "1" || url.searchParams.get("store") === "1").toBe(true);
        authStarts++; authenticated = true;
        const issuedAt = Math.floor(Date.now() / 1000);
        const payload = Buffer.from(JSON.stringify({ authUserId: user, issuedAt, expiresAt: issuedAt + 3600 })).toString("base64url");
        await context.addCookies([{ name: "maju_store_session", value: `${payload}.${createHash("sha256").update(`${payload}.${sessionSecret}`).digest("hex")}`,
          url: origin, httpOnly: true, sameSite: "Lax" }]);
        return route.fulfill({ status: 302, headers: { location: `${origin}/store?view=home` }, body: "" });
      }
      if (url.pathname === "/api/storefront" && route.request().method() === "PUT") {
        expect(authenticated).toBe(true); submissions++; submitted.push(route.request().postDataJSON());
        return route.fulfill({ json: { result: { id: receipt.id, revision: 1 } } });
      }
      if (url.pathname === "/api/storefront") return route.fulfill({ json: {
        mobileOrderPages: true, mobileShellV2: true, quantityStepperEnabled: true, store,
        ...(!authenticated ? { memberLogin: { enabled: true, companyId: company, storeAccountId: account } } : {}),
        orders: submissions ? [receipt] : [], preferences: [], historyPage: 1, historyHasMore: false,
      } });
      if (url.pathname === "/api/storefront/catalog") return route.fulfill({ json: { page: 1, hasMore: false, marketPriceNotice: "", lines: store.lines.map(line => ({ ...line, price: line.unitPrice, isMarket: false, todayBasePrice: null, lastDispatch: null })) } });
      if (url.pathname === "/api/store/information") return route.fulfill({ json: {
        storeName: "합성 식당", representativeName: "합성 담당", phone: "", businessRegistrationNumber: "", canEdit: false } });
      if (url.pathname.startsWith("/api/")) throw new Error(`Unmocked synthetic API: ${url.pathname}`);
      return route.continue();
    });
    // A document token cannot stand in for member authentication.
    await page.goto(`${origin}/store?view=order#${token}`);
    const popupPromise = context.waitForEvent("page");
    await page.getByRole("button", { name: "카카오톡으로 로그인하기", exact: true }).click();
    const popup = await popupPromise;
    await expect(popup).toHaveURL(/\/store\?view=home$/);
    await popup.close();
    await page.reload();
    expect(authStarts).toBe(1);
    const nav = width === 390 ? page.getByRole("navigation", { name: "매장 메뉴" }) : page.getByRole("navigation", { name: "주요 작업공간" });
    for (const [label, view] of [["주문 내역", "history"], ["내 매장", "info"], ["홈", "home"]]) {
      await nav.getByRole("link", { name: width === 1440 && label === "내 매장" ? "매장 정보" : label, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`[?&]view=${view}(?:&|$)`));
      expect(new URL(page.url()).hash).toBe("");
      await expect(page.getByTestId("store-member-workspace")).toBeVisible();
    }
    const start = page.getByRole("link", { name: /주문하기/ }).first();
    await start.click(); // A second click must not be needed to reach products.
    await expect(page.getByRole("button", { name: "농산", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "농산", exact: true }).click();
    await expect(page.getByText("합성 두부", { exact: true })).not.toBeVisible();
    if (width === 390) {
      const increase = page.getByRole("button", { name: "합성 양파 수량 늘리기", exact: true });
      await increase.click(); await increase.click();
    } else {
      const quantity = page.getByRole("textbox", { name: "합성 양파 수량", exact: true });
      await quantity.fill("2"); await quantity.blur();
    }
    if (width === 390) await page.getByRole("button", { name: "장바구니", exact: true }).click();
    const cart = width === 390 ? page.getByRole("dialog", { name: "장바구니", exact: true }) : page.getByRole("complementary", { name: "장바구니" });
    await expect(cart).toContainText("2,000원");
    if (width === 1440) await page.getByRole("button", { name: "주문 확인으로", exact: true }).click();
    await page.getByRole("button", { name: "주문 접수", exact: true }).click();
    if (width === 390) await expect(page.getByRole("region", { name: "접수 완료" })).toContainText("주문이 접수됐습니다");
    else await expect(page.getByText("주문을 받았습니다. 주문 내역에서 확인해 주세요.", { exact: true })).toBeVisible();
    expect(submissions).toBe(1);
    expect(submitted).toEqual([expect.objectContaining({ token, deliveryDate: day,
      lines: [{ productId: "synthetic-onion", promotionId: null, quantity: 2 }] })]);
    expect(backendWrites).toBe(0);
    expect([...unexpectedReads]).toEqual([]);
    await info.attach(`synthetic-member-${width}`, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
  });
});
