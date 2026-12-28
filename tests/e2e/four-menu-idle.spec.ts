import { expect } from "@playwright/test";
import { leads, test } from "./fixtures/leads-navigation-idle";
import { storeTab } from "./store-tab";
const storefront = {
  store: { title: "합성 공개 단가표", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "합성 주소", version: 2, validUntil: "2099-12-31", priceAvailable: true, canOrder: false, deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] }, nextDeliveryDate: null, selectedDeliveryDate: "2099-01-01", notice: "", marketPriceNotice: "", policy: { weekdays: [], holidays: [], cutoffDaysBefore: 1, cutoffTime: "22:00", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 }, lines: [{ key: "product", productId: "product", promotionId: null, name: "합성 미림", brand: "", spec: "18L", unit: "통", badge: "", taxType: "exempt", unitPrice: 1000, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null }] },
  orders: [], preferences: [], historyPage: 1, historyHasMore: false,
};

for (const width of [390, 1440]) test(`직원 리드·주문과 매장 홈·주문 메뉴 이동 및 대기 안정성 ${width}px`, async ({ page, idleApp }) => {
  test.setTimeout(360000);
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

  await page.goto(idleApp.origin + "/leads");
  await expect(page.getByText("합성리드 0001", { exact: true }).first()).toBeVisible({ timeout: 60000 });
  await idle("직원 리드");
  if (width === 390) {
    await page.goto(idleApp.origin + "/mobile/leads?fixture=m2");
    const list = page.locator("#lead-list");
    await expect(list.getByRole("button", { name: "진행 중", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(list.getByText("합성리드 0001", { exact: true }).first()).toBeVisible({ timeout: 60000 });
    await idle("모바일 전용 리드");
    await page.goto(idleApp.origin + "/leads");
    await expect(page.getByText("합성리드 0001", { exact: true }).first()).toBeVisible();
  }
  async function navigate(path: string) {
    const link = page.locator(`a[href="${path}"]:visible`).first();
    if (width === 390 && !await link.isVisible()) await page.getByLabel("메뉴 열기", { exact: true }).click();
    await link.click();
    await expect.poll(() => new URL(page.url()).pathname).toBe(path);
  }
  await navigate("/orders");
  await expect(page.getByRole("heading", { name: "주문 찾기", exact: true })).toBeVisible();
  await idle("직원 주문");
  await navigate("/leads");
  await expect(page.getByText("합성리드 0001", { exact: true }).first()).toBeVisible();

  await page.route("**/api/storefront", route => route.fulfill({ json: {
    ...storefront, homeV2: true, store: { ...storefront.store, canOrder: true },
  } }));
  await page.goto(idleApp.origin + "/store?view=home#synthetic-four-menu");
  await expect(page.getByText("다음 배송일:", { exact: false })).toBeVisible({ timeout: 30000 });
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