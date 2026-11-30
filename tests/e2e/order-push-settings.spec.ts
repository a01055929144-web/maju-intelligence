import { expect, test } from "@playwright/test";

for (const width of [1440, 390]) test(`R22-b push settings and real worker boundary at ${width}px`, async ({ page, context }, info) => {
  page.setDefaultTimeout(15_000);
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => {
    let subscribed = false;
    Object.defineProperty(Notification, "requestPermission", { value: async () => "granted" });
    const json = { endpoint: "https://fcm.googleapis.com/synthetic-device", keys: { p256dh: "synthetic", auth: "synthetic" } };
    const subscription = { toJSON: () => json, unsubscribe: async () => { subscribed = false; return true; } };
    const device = Object.assign(subscription, { endpoint: json.endpoint, expirationTime: null, options: { applicationServerKey: null, userVisibleOnly: true }, getKey: () => null });
    PushManager.prototype.getSubscription = async () => subscribed ? device : null;
    PushManager.prototype.subscribe = async () => { subscribed = true; return device; };
  });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/customer/me", route => route.fulfill({ json: { features: { pricing: true, storeOrdering: true }, session: { companyId: "synthetic", userId: "synthetic", workspaceRole: "owner" } } }));
  await page.route("**/api/customer/order-notification-count", route => route.fulfill({ json: { count: 0 } }));
  let saved = 0, deleted = 0;
  await page.route("**/api/customer/order-push", route => {
    if (route.request().method() === "POST") { saved++; return route.fulfill({ json: { enabled: true } }); }
    if (route.request().method() === "DELETE") { deleted++; return route.fulfill({ json: { enabled: false } }); }
    return route.fulfill({ json: { publicKey: "BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" } });
  });
  await page.goto("/orders/notifications");
  await expect(page.getByRole("button", { name: "주문 알림 켜기", exact: true })).toBeEnabled();
  const workerReady = context.waitForEvent("serviceworker");
  await page.getByRole("button", { name: "주문 알림 켜기", exact: true }).click();
  const worker = await workerReady;
  await expect(page.getByRole("button", { name: "주문 알림 끄기", exact: true })).toBeVisible();
  expect(saved).toBe(1);
  await worker.evaluate(async () => {
    const registration = Reflect.get(self, "registration");
    registration.showNotification = async (title: string, options: NotificationOptions) => { Reflect.set(self, "syntheticShown", { title, ...options }); };
    self.dispatchEvent(new (Reflect.get(self, "PushEvent"))("push", { data: JSON.stringify({ title: "MAJU 주문 재확인", body: "합성 매장 · 2099-01-01 · 1품목 · 1,000원", url: "https://foreign.test/token", tag: "synthetic" }) }));
  });
  expect(await worker.evaluate(() => Reflect.get(self, "syntheticShown"))).toMatchObject({ title: "MAJU 주문 재확인", data: { url: "/orders" } });
  await expect(page.getByRole("list", { name: "아이폰 홈 화면 추가 순서" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.screenshot({ path: info.outputPath(`r22b-push-settings-${width}.png`), fullPage: true });
  await page.getByRole("button", { name: "주문 알림 끄기", exact: true }).click();
  await expect(page.getByRole("button", { name: "주문 알림 켜기", exact: true })).toBeVisible();
  expect(deleted).toBe(1);
});
