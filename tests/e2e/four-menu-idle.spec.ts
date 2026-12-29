
import { leads } from "./fixtures/leads-navigation-idle";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, copyFile, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test as base } from "@playwright/test";

const company = "00000000-0000-4000-8000-000000000001";
async function startApp() {
  const root = process.cwd();
  const parent = path.join(root, "test-results");
  await mkdir(parent, { recursive: true });
  const dir = await mkdtemp(path.join(parent, "leads-idle-app-"));
  for (const name of ["app", "components", "application", "domains", "lib", "hooks", "types", "styles"])
    if (existsSync(path.join(root, name))) await cp(path.join(root, name), path.join(dir, name), { recursive: true });
  for (const name of ["package.json", "tsconfig.json", "next-env.d.ts", "postcss.config.mjs", "tailwind.config.ts", "middleware.ts", "instrumentation.ts"])
    await copyFile(path.join(root, name), path.join(dir, name));
  await symlink(path.join(root, "public"), path.join(dir, "public"), "junction");
  const modules = path.join(root, "node_modules");
  if (existsSync(path.join(modules, "pdfjs-dist/package.json"))) {
    await symlink(modules, path.join(dir, "node_modules"), "junction");
  } else {
    // Optional local, lockfile-version cache repair; never modify shared modules.
    const cached = process.env.LEADS_IDLE_PDFJS_DIR;
    const locked = JSON.parse(await readFile(path.join(root, "package-lock.json"), "utf8")).packages["node_modules/pdfjs-dist"].version;
    if (!cached || JSON.parse(await readFile(path.join(cached, "package.json"), "utf8")).version !== locked)
      throw new Error("Isolated dependency missing: lockfile pdfjs-dist required");
    await mkdir(path.join(dir, "node_modules"));
    for (const entry of await readdir(modules, { withFileTypes: true })) {
      if (entry.name === "pdfjs-dist") continue;
      const source = path.join(modules, entry.name), target = path.join(dir, "node_modules", entry.name);
      if (entry.isDirectory()) await symlink(source, target, "junction");
      else if (entry.isFile()) await copyFile(source, target);
    }
    await symlink(path.resolve(cached), path.join(dir, "node_modules/pdfjs-dist"), "junction");
  }
  await writeFile(path.join(dir, "next.config.mjs"), `import base from ${JSON.stringify(pathToFileURL(path.join(root, "next.config.mjs")).href)};export default {...base,devIndicators:false};`);
  const reservation = createServer();
  await new Promise<void>(resolve => reservation.listen(0, "127.0.0.1", resolve));
  const address = reservation.address();
  if (!address || typeof address === "string") throw new Error("Isolated port unavailable");
  const port = address.port, origin = `http://127.0.0.1:${port}`;
  await new Promise<void>(resolve => reservation.close(() => resolve()));
  const password = randomBytes(24).toString("hex");
  const env: NodeJS.ProcessEnv = {};
  for (const name of ["PATH", "Path", "SystemRoot", "WINDIR", "TEMP", "TMP", "HOME", "USERPROFILE"])
    if (process.env[name]) env[name] = process.env[name];
  Object.assign(env, {
    NODE_ENV: "development", NEXT_TELEMETRY_DISABLED: "1", FEATURE_PROFILES_DB: "off",
    FEATURE_MOBILE_SHELL_V2_COMPANY_IDS: company, CUSTOMER_EMAIL: "idle-owner@example.test", CUSTOMER_PASSWORD: password, CUSTOMER_COMPANY_ID: company,
    ADMIN_SESSION_SECRET: randomBytes(32).toString("hex"),
    PRICE_SHEETS_ENABLED: "true", STORE_ORDERING_ENABLED: "true",
    STORE_LINK_SECRET: randomBytes(32).toString("hex"), STORE_PUBLIC_BASE_URL: origin,
    FEATURE_PRICING_COMPANY_IDS: company, FEATURE_STORE_ORDERING_COMPANY_IDS: company,
  });
  const script = `const http=require('node:http');const app=require('next')({dev:true,hostname:'127.0.0.1',port:${port}});app.prepare().then(()=>http.createServer(app.getRequestHandler()).listen(${port},'127.0.0.1')).catch(()=>process.exit(1));`;
  const child = spawn(process.execPath, ["-e", script], { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream?.on("data", chunk => { output = (output + String(chunk)).slice(-12000); });
  return { origin, password,
    diagnostics: () => ({ codes: Array.from(new Set(output.match(/\b(?:ENOENT|ENOSPC|ENOMEM|ECONNRESET|MODULE_NOT_FOUND)\b/g) ?? [])), compileError: /Module not found|Can't resolve/.test(output) }),
    async close() {
      child.kill();
      if (child.exitCode === null) await new Promise<void>(resolve => { const timer = setTimeout(resolve, 10000); child.once("exit", () => { clearTimeout(timer); resolve(); }); });
      // Remove only this generated build; retain source/junctions for diagnostics.
      await rm(path.join(dir, ".next"), { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined);
    },
  };
}

export const test = base.extend<object, { idleApp: Awaited<ReturnType<typeof startApp>> }>({
  idleApp: [async ({}, use) => {
    const app = await startApp();
    try { await use(app); } finally { console.info("[CX-T3 environment]", JSON.stringify(app.diagnostics())); await app.close(); }
  }, { scope: "worker", timeout: 360000 }],
});


import { storeTab } from "./store-tab";
const storefront = {
  store: { title: "합성 공개 단가표", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "합성 주소", version: 2, validUntil: "2099-12-31", priceAvailable: true, canOrder: false, deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] }, nextDeliveryDate: null, selectedDeliveryDate: "2099-01-01", notice: "", marketPriceNotice: "", policy: { weekdays: [], holidays: [], cutoffDaysBefore: 1, cutoffTime: "22:00", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 }, lines: [{ key: "product", productId: "product", promotionId: null, name: "합성 미림", brand: "", spec: "18L", unit: "통", badge: "", taxType: "exempt", unitPrice: 1000, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null }] },
  orders: [], preferences: [], historyPage: 1, historyHasMore: false,
};

for (const width of [390, 1440]) test(`직원 리드·주문과 매장 홈·주문 메뉴 이동 및 대기 안정성 ${width}px`, async ({ page, idleApp }) => {
  test.setTimeout(720000);
  await page.setViewportSize({ width, height: 900 });
  await expect.poll(async () => {
    try { return (await page.request.get(`${idleApp.origin}/api/customer/me`, { timeout: 5000 })).status(); }
    catch { return 0; }
  }, { timeout: 240000 }).toBe(401);
  const login = await page.request.post(`${idleApp.origin}/api/customer/login`, {
    data: { email: "idle-owner@example.test", password: idleApp.password },
  });
  expect(login.status()).toBe(200); // Real development login, never a forged session.
  let leadRequests = 0;
  const writes: string[] = [], runtimeErrors: string[] = [];
  page.on("pageerror", error => runtimeErrors.push(error.name));
  page.on("console", message => { if (/Maximum update depth|Too many re-renders/.test(message.text())) runtimeErrors.push("render-loop"); });
  await page.route(url => url.origin !== idleApp.origin, route => route.abort());
  await page.route("**/api/**", route => {
    const request = route.request(), pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET") { writes.push(pathname); return route.fulfill({ status: 405, json: {} }); }
    if (pathname === "/api/customer/me") return route.continue();
    if (pathname === "/api/leads/permits") {
      leadRequests++;
      return route.fulfill({ json: { leads: page.url().includes("/mobile/leads") ? [{ ...leads[0], status: "연락 완료", lastContactAt: new Date().toISOString() }] : leads, total: leads.length, salesAreas: [], salesRegionsConfigured: true } });
    }
    const responses: Record<string, object> = {
      "/api/leads/favorites": { favorites: [] }, "/api/store-signups": { newCount: 0, leads: {} },
      "/api/leads/permits/sources": {}, "/api/leads/permits/keyword-search-regions": { regions: [] },
      "/api/customer/order-notification-count": { count: 0 }, "/api/public/store-inquiries": { items: [] },
      "/api/orders": { items: [] },
    };
    return route.fulfill({ json: responses[pathname] ?? {} });
  });
  async function idle(label: string) {
    await page.evaluate(() => new Promise<void>((resolve, reject) => {
      const observer = new MutationObserver(reset);
      const deadline = setTimeout(() => {
        observer.disconnect();
        clearTimeout(timer);
        reject(new Error("화면이 10초 안에 안정되지 않았습니다"));
      }, 10000);
      let timer: ReturnType<typeof setTimeout>;
      function reset() {
        clearTimeout(timer);
        timer = setTimeout(() => {
          observer.disconnect();
          clearTimeout(deadline);
          resolve();
        }, 500);
      }
      observer.observe(document.body, { subtree: true, attributes: true, characterData: true, childList: true });
      reset();
    }));
    const changes = await page.evaluate(async () => {
      let count = 0;
      const observer = new MutationObserver(records => { count += records.length; });
      observer.observe(document.body, { subtree: true, attributes: true, characterData: true, childList: true });
      await new Promise(resolve => setTimeout(resolve, 3000));
      observer.disconnect();
      return count;
    });
    console.info({ width, label, changes });
    expect(changes, label).toBeLessThanOrEqual(5);
    expect(runtimeErrors).toEqual([]);
    expect(writes).toEqual([]);
  }

  console.log('isolated login ready');
  await page.goto(idleApp.origin + "/leads", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("합성리드 0001", { exact: true }).first()).toBeVisible({ timeout: 60000 });
  await idle("직원 리드");
  if (width === 390) {
    await page.goto(idleApp.origin + "/mobile/leads", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/mobile\/leads$/);
    const list = page.locator("#lead-list");
    await expect(list.getByRole("button", { name: "진행 중", exact: true })).toHaveAttribute("aria-pressed", "true", { timeout: 60000 });
    await expect(list.getByText("합성리드 0001", { exact: true }).first()).toBeVisible({ timeout: 60000 });
    await idle("모바일 전용 리드");
    await page.goto(idleApp.origin + "/leads", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("합성리드 0001", { exact: true }).first()).toBeVisible();
  }
  async function navigate(path: string) {
    const link = page.locator(`a[href="${path}"]:visible`).first();
    if (width === 390 && !await link.isVisible()) await page.getByLabel("메뉴 열기", { exact: true }).click();
    await link.click();
    await expect.poll(() => new URL(page.url()).pathname, {timeout: 15000}).toBe(path);
  }
  expect((await page.request.get(idleApp.origin + "/orders", { timeout: 120000 })).status()).toBe(200);
  await navigate("/orders");
  await expect(page.getByRole("heading", { name: "주문 찾기", exact: true })).toBeVisible({timeout: 60000});
  await idle("직원 주문");
  await navigate("/leads");
  await expect(page.getByText("합성리드 0001", { exact: true }).first()).toBeVisible();

  await page.route("**/api/storefront", route => route.fulfill({ json: {
    ...storefront, homeV2: true, store: { ...storefront.store, canOrder: true },
  } }));
  await page.goto(idleApp.origin + "/store?view=home#synthetic-four-menu");
  await expect(page.getByText("다음 배송일:", { exact: false }).first()).toBeVisible({ timeout: 30000 });
  await idle("매장 홈");
  await storeTab(page, "주문").click();
  await expect(page.getByText("합성 미림", { exact: true }).first()).toBeVisible();
  await idle("매장 주문");
  await storeTab(page, "홈").click();
  await expect(page.getByText("다음 배송일:", { exact: false })).toBeVisible();
  expect(leadRequests).toBeGreaterThan(0);
  expect(runtimeErrors).toEqual([]);
  expect(writes).toEqual([]);
});