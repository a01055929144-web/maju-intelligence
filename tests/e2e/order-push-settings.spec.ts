import { expect, test } from "@playwright/test";

test("R22-b MAJU installation button opens the Android prompt captured before settings navigation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (Linux; Android 14) Chrome/145.0 Mobile Safari/537.36" });
  });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBe(true);
  await page.route(/\/api\/customer\/order-notification-count\?badge=1$/, route => route.fulfill({ json: { count: 1, hasNewOrders: true } }));
  await page.goto("/mobile/today?fixture=r22&pushBadge=1");
  const setup = page.getByRole("link", { name: "이 휴대폰에서 알림 켜기" });
  await expect(setup).toBeVisible();
  expect(await page.evaluate(() => {
    const prompt = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      async prompt() {
        document.documentElement.dataset.installPrompt = "opened";
        return { outcome: "accepted" };
      },
    });
    return window.dispatchEvent(prompt);
  })).toBe(false);
  await setup.click();
  const install = page.getByRole("button", { name: "MAJU 앱 설치" });
  await expect(install).toBeVisible();
  expect((await install.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await expect(page.locator("html")).not.toHaveAttribute("data-install-prompt", "opened");
  await install.click();
  await expect(page.locator("html")).toHaveAttribute("data-install-prompt", "opened");
  await expect(install).toHaveCount(0);
  await expect(page.getByText("홈 화면의 MAJU 앱을 열고 주문 알림을 켜세요.", { exact: true })).toBeVisible();
});

test("R22-b MAJU installation button gives iPhone users the Safari installation steps", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1" });
  });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBe(true);
  await page.goto("/orders/notifications");
  const steps = page.getByRole("list", { name: "아이폰 홈 화면 추가 순서" });
  await expect(steps).toHaveCount(0);
  await page.getByRole("button", { name: "MAJU 앱 설치" }).click();
  await expect(steps.getByRole("listitem")).toHaveText([
    "Safari에서 공유를 누르세요.", "홈 화면에 추가를 선택하세요.", "웹 앱으로 열기가 보이면 켜고 추가를 누르세요.",
  ]);
});

for (const inKakao of [false, true]) test(`R22-b staff order banner offers setup once at 390px (Kakao=${inKakao})`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(inKakao => {
    if (inKakao) Object.defineProperty(navigator, "userAgent", { value: `${navigator.userAgent} KAKAOTALK` });
    Object.defineProperty(navigator, "setAppBadge", { value: async (value: number) => { document.documentElement.dataset.testBadge = String(value); } });
    Object.defineProperty(navigator, "clearAppBadge", { value: async () => { document.documentElement.dataset.testBadge = "0"; } });
  }, inKakao);
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBe(true);
  let count = 3;
  await page.route(/\/api\/customer\/order-notification-count\?badge=1$/, route => route.fulfill({ json: { count, hasNewOrders: count > 0 } }));
  await page.goto("/mobile/today?fixture=r22&pushBadge=1");
  await expect(page.locator('head link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
  const banner = page.getByRole("link", { name: "새 주문 3건", exact: true });
  await expect(banner).toHaveAttribute("href", "/orders");
  expect((await banner.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  const setupLink = page.getByRole("link", { name: "이 휴대폰에서 알림 켜기" });
  const setupGuide = page.getByRole("region", { name: "이 휴대폰에서 알림 켜기" });
  if (inKakao) {
    await expect(setupLink).toHaveCount(0);
    await expect(setupGuide.getByRole("listitem")).toHaveText([
      "Chrome으로 열기 (아이폰은 Safari)", "홈 화면에 MAJU 설치", "홈 화면의 MAJU를 열고 주문 알림 허용",
    ]);
  } else await expect(setupLink).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-test-badge", "3");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  count = 0;
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-test-badge", "0");
  await expect(banner).toHaveCount(0);
  await expect(setupLink).toHaveCount(0);
  await expect(setupGuide).toHaveCount(0);
});

for (const width of [1440, 390]) test(`R22-b push settings and real worker boundary at ${width}px`, async ({ page, context }, info) => {
  page.setDefaultTimeout(15_000);
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => {
    Object.defineProperty(Notification, "requestPermission", { value: async () => "granted" });
    Object.defineProperty(Notification, "permission", { value: "granted" });
    const json = { endpoint: "https://fcm.googleapis.com/synthetic-device", keys: { p256dh: "synthetic", auth: "synthetic" } };
    const device = (key: ArrayBuffer) => ({
      endpoint: json.endpoint, toJSON: () => json, expirationTime: null, options: { applicationServerKey: key, userVisibleOnly: true }, getKey: () => null,
      unsubscribe: async () => { sessionStorage.removeItem("synthetic-push-key"); return true; },
    });
    PushManager.prototype.getSubscription = async () => {
      const stored = sessionStorage.getItem("synthetic-push-key");
      return stored ? device(Uint8Array.from(atob(stored), byte => byte.charCodeAt(0)).buffer) : null;
    };
    PushManager.prototype.subscribe = async options => {
      const key = options?.applicationServerKey;
      if (!ArrayBuffer.isView(key)) throw new Error("Synthetic subscribe requires key bytes");
      const bytes = new Uint8Array(key.buffer, key.byteOffset, key.byteLength);
      sessionStorage.setItem("synthetic-push-key", btoa(String.fromCharCode(...bytes)));
      return device(bytes.slice().buffer);
    };
  });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/customer/me", route => route.fulfill({ json: { features: { pricing: true, storeOrdering: true }, session: { companyId: "synthetic", userId: "synthetic", workspaceRole: "owner" } } }));
  await page.route("**/api/customer/order-notification-count", route => route.fulfill({ json: { count: 0 } }));
  let saved = 0, deleted = 0;
  const publicKey = Buffer.alloc(65);
  publicKey[0] = 4;
  await page.route(/\/api\/customer\/order-push(?:\?|$)/, route => {
    if (route.request().method() === "POST") { saved++; return route.fulfill({ json: { enabled: true } }); }
    if (route.request().method() === "DELETE") { deleted++; return route.fulfill({ json: { enabled: false } }); }
    return route.fulfill({ json: { publicKey: publicKey.toString("base64url"), enabled: saved > deleted } });
  });
  await page.goto("/orders/notifications");
  await expect(page.getByRole("button", { name: "주문 알림 켜기", exact: true })).toBeEnabled();
  const android = page.getByRole("region", { name: "안드로이드 앱 설치와 배지" });
  await expect(android).toContainText("홈 화면의 MAJU 앱");
  await expect(android).toContainText("앱 아이콘 배지");
  await expect(android).toContainText("배지 숫자는 MAJU의 새 주문 수와 다를 수 있습니다");
  expect(saved).toBe(0); expect(deleted).toBe(0);
  const manifestLink = page.locator('head link[rel="manifest"]');
  await expect(manifestLink).toHaveAttribute("href", "/manifest.webmanifest");
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
  const manifestResponse = await page.request.get("/manifest.webmanifest");
  expect(manifestResponse.headers()["content-type"]).toMatch(/^application\/manifest\+json\b/);
  const manifest = await manifestResponse.json();
  expect(manifest).toMatchObject({ start_url: "/orders/notifications", scope: "/", display: "standalone" });
  for (const size of [192, 512]) {
    const src = `/order-push-icon-${size}.png`;
    expect(manifest.icons).toContainEqual({ src, sizes: `${size}x${size}`, type: "image/png", purpose: "any" });
    const response = await page.request.get(src);
    expect(response.ok()).toBe(true);
    const png = await response.body();
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([size, size]);
  }
  const workerReady = context.waitForEvent("serviceworker");
  await page.getByRole("button", { name: "주문 알림 켜기", exact: true }).click();
  const worker = await workerReady;
  await expect(page.getByRole("button", { name: "주문 알림 끄기", exact: true })).toBeVisible();
  expect(saved).toBe(1);
  await worker.evaluate(async () => {
    const registration = Reflect.get(self, "registration");
    Object.defineProperty(self.navigator, "setAppBadge", { value: async (count: number) => { Reflect.set(self, "syntheticBadge", count); } });
    Object.defineProperty(self.navigator, "clearAppBadge", { value: async () => { Reflect.set(self, "syntheticBadge", 0); } });
    Object.defineProperty(self, "fetch", { value: async () => Response.json({ count: 2, hasNewOrders: true }) });
    registration.showNotification = async (title: string, options: NotificationOptions) => { Reflect.set(self, "syntheticShown", { title, ...options }); };
    self.dispatchEvent(new (Reflect.get(self, "PushEvent"))("push", { data: JSON.stringify({ title: "MAJU 주문 재확인", body: "합성 매장 · 2099-01-01 · 1품목 · 1,000원", url: "https://foreign.test/token", tag: "synthetic" }) }));
  });
  expect(await worker.evaluate(() => Reflect.get(self, "syntheticShown"))).toMatchObject({ title: "MAJU 주문 재확인", data: { url: "/orders" } });
  await expect.poll(() => worker.evaluate(() => Reflect.get(self, "syntheticBadge"))).toBe(2);
  await expect(page.getByRole("button", { name: "MAJU 앱 설치" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.screenshot({ path: info.outputPath(`r22b-push-settings-${width}.png`), fullPage: true });
  if (width === 390) {
    publicKey[64] = 1;
    await page.reload();
    await expect.poll(() => [saved, deleted]).toEqual([2, 1]);
    await expect(page.getByRole("button", { name: "주문 알림 끄기", exact: true })).toBeEnabled();
    expect(await page.evaluate(() => sessionStorage.getItem("synthetic-push-key"))).toBe(publicKey.toString("base64"));
  }
  await page.getByRole("button", { name: "주문 알림 끄기", exact: true }).click();
  await expect(page.getByRole("button", { name: "주문 알림 켜기", exact: true })).toBeVisible();
  expect(deleted).toBe(width === 390 ? 2 : 1);
});
