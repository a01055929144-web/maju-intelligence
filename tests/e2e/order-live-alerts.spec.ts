import { expect, test } from "@playwright/test";

for (const width of [1440, 390]) test(`R22-b desktop alert lifecycle and title at ${width}px`, async ({ page }, info) => {
  page.setDefaultTimeout(15_000);
  await page.setViewportSize({ width, height: 900 });
  await page.clock.install();
  await page.addInitScript(() => {
    const state = { notifications: 0, sounds: 0, permission: "granted", hidden: false };
    Object.assign(window, { syntheticAlerts: state });
    Object.defineProperty(document, "visibilityState", { get: () => state.hidden ? "hidden" : "visible" });
    class FakeNotification {
      static get permission() { return state.permission; }
      static async requestPermission() { return state.permission; }
      onclick = null;
      constructor() { state.notifications++; }
      close() {}
    }
    class FakeAudio {
      state = "running"; currentTime = 0; destination = {};
      async resume() { this.state = "running"; }
      async suspend() { this.state = "suspended"; }
      async close() { this.state = "closed"; }
      createOscillator() { return { connect() {}, disconnect() {}, start() { state.sounds++; }, stop() {}, onended: null }; }
      createGain() { return { connect() {}, disconnect() {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } }; }
    }
    Object.assign(window, { Notification: FakeNotification, AudioContext: FakeAudio });
  });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/customer/me", route => route.fulfill({ json: {
    features: { pricing: true, storeOrdering: true, orderLiveUpdates: true },
    session: { companyId: "synthetic-company", userId: "synthetic-owner", workspaceRole: "owner" },
  } }));
  let count = 1, reads = 0, event = 1;
  await page.route("**/api/customer/order-notification-count", route => { reads++; return route.fulfill({ json: { count, liveUpdates: true, eventKey: String(event).padStart(64, "0") } }); });
  await page.route("**/api/customer/store-notifications", route => route.fulfill({ json: { items: [{ id: "profile", notificationType: "store_profile_changed", subject: "합성 정보 변경", createdAt: "2026-11-30T00:00:00Z", readAt: null, processedAt: null }] } }));
  await page.route("**/api/orders?*", route => route.fulfill({ json: { items: Array.from({ length: count }, (_, index) => ({ id: "synthetic-"+index, customerName: "합성 매장 "+(index+1), status: "submitted", revision: 1, deliveryDate: "2099-01-01", submittedAt: "2026-11-30T00:00:00Z", updatedAt: "2026-11-30T00:00:00Z", knownTotal: 1000, hasMarketPrice: false, supplyAmount: 1000, taxAmount: 0, requestMemo: "", orderedBy: "합성 점주", lines: [] })), statusCounts: { submitted: count }, hasMore: false } }));
  await page.goto("/orders");
  await expect(page).toHaveTitle(/^\(1\) 주문 관리/);
  expect(await page.evaluate(() => Reflect.get(window, "syntheticAlerts").notifications)).toBe(0);
  await page.getByRole("button", { name: "주문 소리 켜기", exact: true }).click();
  await page.getByRole("button", { name: "브라우저 알림 켜기", exact: true }).click();
  await expect(page.getByRole("button", { name: "브라우저 알림 끄기", exact: true })).toBeVisible();
  await page.evaluate(() => { Reflect.get(window, "syntheticAlerts").hidden = true; document.dispatchEvent(new Event("visibilitychange")); });
  count = 2; event++;
  await page.clock.runFor(15_000);
  await expect(page).toHaveTitle(/^\(2\) 주문 관리/);
  expect(await page.evaluate(() => Reflect.get(window, "syntheticAlerts"))).toMatchObject({ notifications: 1, sounds: 1 });
  await page.clock.runFor(15_000);
  expect(await page.evaluate(() => Reflect.get(window, "syntheticAlerts").notifications)).toBe(1);
  event++; // A reopened order can arrive while pending count stays unchanged.
  await page.clock.runFor(15_000);
  await expect.poll(() => page.evaluate(() => Reflect.get(window, "syntheticAlerts").notifications)).toBe(2);
  count = 0;
  await page.clock.runFor(15_000);
  await expect(page).toHaveTitle(/^주문 관리/);
  await page.evaluate(() => { Reflect.get(window, "syntheticAlerts").hidden = false; });
  await page.getByRole("button", { name: "주문 소리 끄기", exact: true }).click();
  await page.getByRole("button", { name: "브라우저 알림 끄기", exact: true }).click();
  await page.evaluate(() => { Reflect.get(window, "syntheticAlerts").hidden = true; });
  const pausedReads = reads;
  count = 3; await page.clock.runFor(30_000); expect(reads).toBe(pausedReads);
  await page.evaluate(() => { Reflect.get(window, "syntheticAlerts").hidden = false; document.dispatchEvent(new Event("visibilitychange")); });
  await expect(page).toHaveTitle(/^\(3\) 주문 관리/);
  expect(await page.evaluate(() => Reflect.get(window, "syntheticAlerts"))).toMatchObject({ notifications: 2, sounds: 2 });
  await page.evaluate(() => { Reflect.get(window, "syntheticAlerts").permission = "denied"; });
  await page.getByRole("button", { name: "브라우저 알림 켜기", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "브라우저 알림을 허용" })).toBeVisible();
  await page.getByRole("textbox", { name: "매장 이름 검색", exact: true }).fill("합성");
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await expect(page.getByRole("region", { name: "회사 알림", exact: true })).toContainText("새 주문 3");
  await expect(page.getByRole("tab", { name: /새 주문\s*3/ })).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.screenshot({ path: info.outputPath(`r22b-alerts-${width}.png`), fullPage: true });
  if (width === 390) await page.getByRole("button", { name: "메뉴 열기", exact: true }).click();
  const menuBadge = page.getByRole("navigation", { name: "주요 작업공간", exact: true }).getByRole("link", { name: "주문 관리 3", exact: true });
  await menuBadge.scrollIntoViewIfNeeded();
  await expect(menuBadge).toBeInViewport();
  await page.screenshot({ path: info.outputPath(`r22b-menu-${width}.png`), fullPage: true });
  if (width === 390) await page.getByRole("button", { name: "메뉴 닫기", exact: true }).click();
  await page.route("**/api/customer/order-notification-count", route => route.fulfill({ status: 503, json: { message: "합성 주문 수 조회 실패" } }));
  await page.evaluate(() => window.dispatchEvent(new Event("company-notifications:reload")));
  await expect(page.getByText("매장 정보 바뀜 · 합성 정보 변경", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "회사 알림", exact: true })).toContainText("새 주문 조회 실패");
  await page.route("**/api/customer/me", route => route.fulfill({ json: {
    features: { pricing: true, storeOrdering: true, orderLiveUpdates: false },
    session: { companyId: "synthetic-company", userId: "synthetic-owner", workspaceRole: "owner" },
  } }));
  await page.reload();
  await expect(page.getByRole("button", { name: /주문 소리/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /브라우저 알림/ })).toHaveCount(0);
});
