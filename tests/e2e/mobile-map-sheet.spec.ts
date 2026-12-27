import { expect, test } from "@playwright/test";

for (const width of [1440, 390]) test(`M2 지도 시트는 정류장과 리드를 같은 3단 틀로 보여 준다 (${width}px)`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();

  await page.goto("/mobile/today?fixture=r22");
  await expect(page.getByLabel("지도 목록 종류").getByText("정류장", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "지도 보기" }).click();
  await expect(page.getByLabel("배송 정류장 목록")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath(`m2-stops-${width}.png`), fullPage: false });

  await page.goto("/mobile/map?fixture=m2&tab=new");
  const tabs = page.getByLabel("지도 목록 종류");
  await expect(tabs.getByText("정류장", { exact: true })).toBeVisible();
  await expect(tabs.getByRole("button", { name: "새 매장" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: /테스트 매장 01/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath(`m2-leads-${width}.png`), fullPage: false });
});

for (const width of [1440, 390]) test(`매장 면적은 같은 결과를 평과 ㎡로 걸러 낸다 (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/leads/permits?excludeExcluded=true", (route) => route.fulfill({ json: { leads: [
    { address: "서울 합성로 1", businessName: "작은 합성 매장", id: "small", latitude: 37.5, longitude: 127, status: "미접촉", storeAreaSqm: 20 },
    { address: "서울 합성로 2", businessName: "큰 합성 매장", id: "large", latitude: 37.51, longitude: 127.01, status: "미접촉", storeAreaSqm: 100 }
  ] } }));

  await page.goto("/mobile/map?fixture=m2&tab=new");
  await expect(page.getByRole("button", { name: /작은 합성 매장.*6평/ })).toBeVisible();
  await page.locator("#map-filters > summary").click();
  const filter = page.getByTestId("store-area-range-filter");
  await expect(filter.getByText("면적 정보 있는 매장 2곳 중")).toBeVisible();
  await filter.getByLabel("최소 면적").evaluate((input: HTMLInputElement) => {
    input.value = "2";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(page.getByRole("button", { name: /작은 합성 매장/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /큰 합성 매장/ })).toHaveCount(1);
  await filter.getByRole("button", { name: "㎡로 보기" }).click();
  await expect(page.getByRole("button", { name: /큰 합성 매장.*100㎡/ })).toHaveCount(1);
  if (width === 390) expect((await filter.getByLabel("최소 면적").boundingBox())!.height).toBeGreaterThanOrEqual(44);
});

test("M2 모바일 지도는 다른 탭에서 돌아와도 검색어와 방문 목록을 복원한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => sessionStorage.setItem("maju:mobile-map:explorer:v1", JSON.stringify({ query: "테스트 매장 02", view: "visit" })));
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();

  await page.goto("/mobile/leads?fixture=m2");
  await page.goto("/mobile/map?fixture=m2");

  await expect(page).toHaveURL(/\/mobile\/map/);
  await expect(page.getByRole("button", { name: /테스트 매장 02/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /테스트 매장 01/ })).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem("maju:mobile-map:explorer:v1") || "null"))).toEqual({ query: "테스트 매장 02", view: "visit" });
});

test("M3 모바일 코스는 정류장 이름으로 이동 버튼을 읽고 끝 행을 비활성화한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.goto("/mobile/today?fixture=r22");
  await page.getByRole("button", { name: "전체 코스 보기 · 순서 변경" }).click();

  await expect(page.getByRole("button", { name: "테스트 거래처 01 위로 이동" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "테스트 거래처 01 아래로 이동" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "테스트 거래처 01 길게 눌러 순서 이동" })).toBeEnabled();
});

test("12/27 지도 가는 길: 내 위치에서 가까운 순서로 번호를 매기고 첫 매장 길 안내를 보여 준다", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 37.5, longitude: 127.0 });
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/mobile/driver-sales-stops?nearby=1**", (route) => route.fulfill({ json: { nearby: [
    { address: "합성로 3", distanceM: 330, lat: 37.503, leadId: "00000000-0000-4000-8000-0000000000c3", lng: 127.0, name: "합성 먼 매장", starred: false },
    { address: "합성로 1", distanceM: 110, lat: 37.501, leadId: "00000000-0000-4000-8000-0000000000c1", lng: 127.0, name: "합성 가까운 매장", starred: false },
    { address: "합성로 2", distanceM: 220, lat: 37.502, leadId: "00000000-0000-4000-8000-0000000000c2", lng: 127.0, name: "합성 중간 매장", starred: false }
  ], doneToday: 0, stops: [] } }));
  await page.goto("/mobile/map?fixture=m2&tab=route");
  const next = page.getByTestId("visit-route-next");
  // 12/27: 기본은 걸어서 1시간 — 그 시간 안에 들를 수 있는 곳을 다 고른다.
  await expect(next).toContainText("걸어서 60분 · 3곳");
  await expect(next.getByRole("button", { name: /1\. 합성 가까운 매장 길 안내/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /2\. 합성 중간 매장.*합성로 2/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /3\. 합성 먼 매장.*합성로 3/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  // [넣고 옴] 한 번 → 서버에 넣고 옴 기록 → 그 매장은 빠지고 다음 매장이 1번.
  const posts: Array<Record<string, unknown>> = [];
  await page.route("**/api/mobile/driver-sales-stops", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    posts.push(route.request().postDataJSON() as Record<string, unknown>);
    await route.fulfill({ json: { ok: true, status: "견적 발송", stopId: "00000000-0000-4000-8000-0000000000f1" } });
  });
  await page.getByRole("button", { name: "1. 합성 가까운 매장 넣고 옴" }).click();
  await expect(next).toContainText("오늘 넣고 옴 1곳");
  await expect(next.getByRole("button", { name: /1\. 합성 중간 매장 길 안내/ })).toBeVisible();
  expect(posts[0]).toMatchObject({ leadId: "00000000-0000-4000-8000-0000000000c1", outcome: "completed" });
});

test("12/27 지도 가는 길: 오늘 내 동선에 담은 매장이 있으면 그 매장들로 순서를 짠다", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 37.5, longitude: 127.0 });
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/mobile/driver-sales-stops?nearby=1**", (route) => route.fulfill({ json: { doneToday: 1, nearby: [
    { address: "합성로 9", distanceM: 50, lat: 37.5005, leadId: "00000000-0000-4000-8000-0000000000d9", lng: 127.0, name: "합성 근처 매장", starred: true }
  ], stops: [
    { address: "합성로 5", id: "s1", lat: 37.505, leadId: "00000000-0000-4000-8000-0000000000d5", lng: 127.0, name: "합성 담은 먼 매장", order: 1, status: "planned" },
    { address: "합성로 4", id: "s2", lat: 37.502, leadId: "00000000-0000-4000-8000-0000000000d4", lng: 127.0, name: "합성 담은 가까운 매장", order: 2, status: "planned" },
    { address: "합성로 3", id: "s3", lat: 37.501, leadId: "00000000-0000-4000-8000-0000000000d3", lng: 127.0, name: "합성 다녀온 매장", order: 3, status: "completed" }
  ] } }));
  await page.goto("/mobile/map?fixture=m2&tab=route");
  const next = page.getByTestId("visit-route-next");
  await expect(next).toContainText("오늘 내 동선 2곳");
  await expect(next.getByRole("button", { name: /1\. 합성 담은 가까운 매장 길 안내/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /2\. 합성 담은 먼 매장.*합성로 5/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /합성 근처 매장/ })).toHaveCount(0);
});

test("12/27 지도 가는 길: 실제 걷는 길을 받으면 길 거리·시간으로 보여 준다", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 37.5, longitude: 127.0 });
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/mobile/driver-sales-stops?nearby=1**", (route) => route.fulfill({ json: { doneToday: 0, nearby: [
    { address: "합성로 1", distanceM: 110, lat: 37.501, leadId: "00000000-0000-4000-8000-0000000000e1", lng: 127.0, name: "합성 길 매장", starred: false }
  ], stops: [] } }));
  let pathPoints = 0;
  await page.route("**/api/mobile/visit-route-path", async (route) => {
    pathPoints = (route.request().postDataJSON() as { points: unknown[] }).points.length;
    await route.fulfill({ json: { distanceM: 1640, durationSec: 1380, path: [{ lat: 37.5, lng: 127.0 }, { lat: 37.5005, lng: 127.0005 }, { lat: 37.501, lng: 127.0 }] } });
  });
  await page.goto("/mobile/map?fixture=m2&tab=route");
  await expect(page.getByTestId("visit-route-next")).toContainText("걷는 길 1.6km");
  expect(pathPoints).toBe(2);
});
