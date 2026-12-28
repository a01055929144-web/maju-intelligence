import { expect } from "@playwright/test";
import { test } from "./fixtures/leads-navigation-idle";
import { installKakaoMapStub } from "./helpers/kakao-map-stub";

for (const width of [1440, 390]) test(`CX-R8 괄호 없는 도로명 주소의 행정동 선택은 지도 후보 수를 바꾼다 (${width}px)`, async ({ page, idleApp }) => {
  test.setTimeout(360000); // Isolated development startup is not a navigation speed measurement.
  const rows = ["가람동", "가람동", "나래읍", "다솔면", undefined, "가람동"].map((administrativeDong, index) => ({
    id: `30000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    businessName: `합성 도로명 리드 ${index + 1}`, administrativeDong,
    address: `서울특별시 ${index === 5 ? "다른구" : "새빛구"} 합성로 ${101 + index}`,
    latitude: 37.52 + index / 1000, longitude: 126.98 + index / 1000,
    phone: "", isActive: true, openDate: new Date().toISOString().slice(0, 10), leadPeriod: "new",
    industryPrimary: "한식", industryTags: [], isTargetIndustry: true,
    isTemporaryOperation: false, isTemporaryOperationSuspected: false, isDuplicate: false,
    status: "신규", nextActionReasons: [], scoreTotal: 50, scoreBreakdown: {}, grade: "B",
  }));
  expect(rows.every(row => !/[()]/.test(row.address))).toBe(true);
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await expect.poll(async () => {
    try { return (await page.request.get(`${idleApp.origin}/api/customer/me`, { timeout: 5000 })).status(); }
    catch { return 0; }
  }, { timeout: 120000 }).toBe(401);
  expect((await page.request.post(`${idleApp.origin}/api/customer/login`, {
    data: { email: "idle-owner@example.test", password: idleApp.password },
  })).status()).toBe(200);
  await installKakaoMapStub(page);
  await page.route(url => url.origin !== idleApp.origin, route => route.abort());
  await page.route("**/api/**", route => {
    const request = route.request(), pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET") return route.fulfill({ status: 405, json: {} });
    if (pathname === "/api/customer/me") return route.continue();
    if (pathname === "/api/customers/coordinates") return route.abort();
    if (pathname === "/api/leads/permits")
      // No mock region/dong filtering: actual product state must exclude the other district.
      return route.fulfill({ json: { leads: rows, total: rows.length, salesRegionsConfigured: true } });
    const responses: Record<string, object> = {
      "/api/leads/favorites": { favorites: [] }, "/api/store-signups": { newCount: 0, leads: {} },
      "/api/customer/order-notification-count": { count: 0 }, "/api/public/store-inquiries": { items: [] },
    };
    return route.fulfill({ json: responses[pathname] ?? {} });
  });
  await page.goto(`${idleApp.origin}/map`, { timeout: 120000 });
  const settings = page.locator('summary[aria-label="지도 화면 설정"]');
  if (width < 640) await settings.click();
  await (width < 640 ? page.getByRole("button", { name: "전체 리드", exact: true })
    : page.getByRole("button", { name: /^신규 \d+/ }).and(page.locator("button:not([title])"))).click();
  if (width < 640) {
    await settings.click();
    const toggle = page.locator('button[aria-controls="map-mobile-filters"]');
    if (await toggle.getAttribute("aria-expanded") !== "true") await toggle.click();
  }
  const count = (n: number) => page.getByRole("status").filter({ hasText: `필터 결과 ${n}곳 · 마커 후보 ${n}곳` });
  await expect(count(6)).toBeVisible({ timeout: 30000 });
  await page.getByTitle("영업 지역", { exact: true }).click();
  await page.getByRole("checkbox", { name: /새빛구/ }).check();
  await page.getByRole("button", { name: "적용", exact: true }).click();
  await expect(count(5)).toBeVisible();
  // Real visible select only; never drive the hidden desktop auxiliary control.
  const dong = page.locator('select:has(option[value="가람동"])').filter({ visible: true }).first();
  await expect(dong).toBeVisible();
  for (const [value, expected] of [["가람동", 2], ["나래읍", 1], ["다솔면", 1]] as const) {
    await dong.selectOption(value);
    await expect(count(expected)).toBeVisible();
  }
  await dong.selectOption("");
  await expect(count(5)).toBeVisible(); // Includes the row with unknown dong, excludes the other district.
  console.info("[CX-R8]", JSON.stringify({ width, addressParentheses: false, counts: [6, 5, 2, 1, 1, 5], realKakaoSdk: false }));
});
