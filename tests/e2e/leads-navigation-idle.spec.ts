import { expect } from "@playwright/test";
import { leads, test } from "./fixtures/leads-navigation-idle";

test("CX-T3: 2000 synthetic leads settle and the real menu leaves within two seconds", async ({ page, idleApp }, info) => {
  await expect.poll(async () => {
    try { return (await page.request.get(`${idleApp.origin}/api/customer/me`, { timeout: 5000 })).status(); }
    catch { return 0; }
  }, { timeout: 120000 }).toBe(401);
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
      return route.fulfill({ json: { leads, total: leads.length, salesRegionsConfigured: true } });
    }
    const responses: Record<string, object> = {
      "/api/leads/favorites": { favorites: [] }, "/api/store-signups": { newCount: 0, leads: {} },
      "/api/leads/permits/sources": {}, "/api/leads/permits/keyword-search-regions": { regions: [] },
      "/api/customer/order-notification-count": { count: 0 }, "/api/public/store-inquiries": { items: [] },
      "/api/orders": { items: [] },
    };
    return route.fulfill({ json: responses[pathname] ?? {} });
  });
  // Compile the destination before timing a client transition, not a dev cold build.
  expect((await page.request.get(`${idleApp.origin}/orders`, { timeout: 120000 })).status()).toBe(200);
  await page.goto(`${idleApp.origin}/leads`, { timeout: 120000 });
  await expect(page.getByText("합성리드 0001", { exact: true }).first()).toBeVisible({ timeout: 30000 });
  await expect(page.getByText(/\/ 2,?000곳/)).toBeVisible();
  await expect.poll(() => leadRequests).toBe(1);
  const menu = page.locator('a[href="/orders"]').filter({ visible: true }).first();
  // Lead rows arrive before the real shell's /me response. Do not time hydration.
  await expect(menu).toBeVisible({ timeout: 15000 });
  const settled = await page.evaluate(() => new Promise<boolean>(resolve => {
    let quiet: ReturnType<typeof setTimeout>;
    const finish = (value: boolean) => { clearTimeout(quiet); clearTimeout(deadline); observer.disconnect(); resolve(value); };
    const observer = new MutationObserver(() => { clearTimeout(quiet); quiet = setTimeout(() => finish(true), 500); });
    const deadline = setTimeout(() => finish(false), 10000);
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
    quiet = setTimeout(() => finish(true), 500);
  }));
  expect.soft(settled, "The loaded lead screen must reach a quiet half-second within ten seconds").toBe(true);
  const idle = await page.evaluate(async () => {
    let records = 0, callbacks = 0;
    const kinds: Record<string, number> = {};
    const observer = new MutationObserver(changes => {
      records += changes.length; callbacks++;
      for (const change of changes) {
        const key = `${change.type}:${change.target.nodeName}:${change.attributeName ?? ""}`;
        kinds[key] = (kinds[key] ?? 0) + 1;
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
    const started = performance.now();
    await new Promise(resolve => setTimeout(resolve, 3000));
    observer.disconnect();
    return { records, callbacks, kinds, elapsedMs: Math.round(performance.now() - started) };
  });
  expect(idle.elapsedMs).toBeGreaterThanOrEqual(3000);
  expect.soft(idle.records, "Unattended lead DOM must be almost idle, not continuously rerendering").toBeLessThanOrEqual(5);
  expect.soft(leadRequests, "Idle must not refetch the lead list").toBe(1);
  console.info("[CX-T3 idle]", JSON.stringify({ syntheticLeads: leads.length, leadRequests, ...idle }));
  const started = performance.now();
  await menu.click({ timeout: 2000 });
  await expect(page.getByRole("heading", { name: "주문 찾기", exact: true })).toBeVisible({ timeout: Math.max(1, 2000 - (performance.now() - started)) });
  const navigationMs = Math.round(performance.now() - started);
  expect(new URL(page.url()).pathname).toBe("/orders");
  expect(navigationMs).toBeLessThanOrEqual(2000);
  expect(runtimeErrors).toEqual([]);
  expect(writes).toEqual([]);
  const evidence = { syntheticLeads: leads.length, leadRequests, ...idle, navigationMs, writes: writes.length, realProviderAuth: false };
  console.info("[CX-T3 measured]", JSON.stringify(evidence));
  await info.attach("leads-idle-metrics", { body: JSON.stringify(evidence), contentType: "application/json" });
});
