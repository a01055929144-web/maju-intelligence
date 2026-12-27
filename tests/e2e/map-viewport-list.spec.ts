import { expect, test, type Page } from "@playwright/test";
import { installKakaoMapStub } from "./helpers/kakao-map-stub";

const now = new Date().toISOString();
const lead = (id: string, name: string) => ({
  id, businessName: name, isActive: true, address: `서울 중구 ${name}`, latitude: 37.56, longitude: 126.98, leadPeriod: "old", industryPrimary: "한식", industryTags: [],
  isTargetIndustry: true, isTemporaryOperation: false, isTemporaryOperationSuspected: false, isDuplicate: false, status: "신규", nextActionReasons: [], scoreTotal: 50, scoreBreakdown: {}, grade: "B", createdAt: now, updatedAt: now,
});

const move = (page: Page, bounds: [number, number, number, number]) =>
  page.evaluate(view => (window as unknown as { __setKakaoBounds: (v: number[]) => void }).__setKakaoBounds(view), bounds);

for (const width of [1440, 390]) test(`MAP3 지도 idle은 목록 범위와 전체 보기를 동기화한다 (${width}px)`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await installKakaoMapStub(page);
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("https://**/*", route => route.abort());
  await page.route("**/api/customers/coordinates", route => route.abort());
  await page.route("**/api/address-search?*", route => route.fulfill({ json: { results: [] } }));
  const reads: string[] = [];
  await page.route(/\/api\/leads\/permits\?/, route => {
    reads.push(new URL(route.request().url()).searchParams.get("bounds") || "");
    return route.fulfill({ json: { leads: [
      { ...lead("30000000-0000-4000-8000-000000000101", "지도 안 첫째"), latitude: 37.50, longitude: 127.00 },
      { ...lead("30000000-0000-4000-8000-000000000102", "지도 안 둘째"), latitude: 37.51, longitude: 127.01, status: "기존 거래처" },
      { ...lead("30000000-0000-4000-8000-000000000103", "지도 밖 셋째"), latitude: 37.95, longitude: 127.50 },
      { ...lead("30000000-0000-4000-8000-000000000104", "미정 넷째"), latitude: null, longitude: null },
      { ...lead("30000000-0000-4000-8000-000000000105", "주소해석 다섯째"), latitude: null, longitude: null }
    ], total: 5, salesRegionsConfigured: true } });
  });
  await page.route("**/api/store-signups**", route => route.fulfill({ json: {
    newCount: 1, leads: {
      "30000000-0000-4000-8000-000000000101": "signed_up",
      "30000000-0000-4000-8000-000000000105": "ordering"
    }
  } }));
  await page.goto("/map?panel=salesLead&companyId=00000000-0000-4000-8000-000000000001");
  const sales = page.getByRole("navigation", { name: "지도 통합 탐색" }).getByRole("button", { name: /^영업 / });
  async function openSales() {
    await sales.waitFor({ timeout: 60000 });
    if (await sales.getAttribute("aria-current") !== "page") await sales.click();
  }
  await openSales();
  const header = page.getByText("지도 안 3곳 · 전체 5곳", { exact: true });
  await expect(header).toBeVisible({ timeout: 16000 });
  await expect(page.getByText("위치 확인 중 1곳", { exact: true })).toBeVisible();
  const first = page.getByRole("checkbox", { name: "지도 안 첫째 선택" });
  await expect(page.getByRole("button", { name: "주소해석 다섯째", exact: true })).toBeVisible();
  for (const label of ["카카오 가입 · 첫 주문 전", "카카오 가입 · 주문 중", "기존 거래처"]) {
    await expect(page.getByText(label, { exact: true }).and(page.locator("span:not([data-map-fixture] *)")).first()).toBeVisible();
  }
  await first.check();
  await expect(first).toBeChecked();
  await expect.poll(() => reads.some(Boolean)).toBeTruthy();
  const initialReads = reads.length;
  await move(page, [37.505, 127.005, 37.515, 127.015]);
  await expect(page.getByText("지도 안 1곳 · 전체 5곳", { exact: true })).toBeVisible();
  await expect(first).toHaveCount(0);
  await expect(page.getByText("1곳 선택", { exact: true })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "전체", exact: true })).not.toBeChecked();
  await page.getByRole("checkbox", { name: "전체", exact: true }).check();
  await expect(page.getByText("2곳 선택", { exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: "전체", exact: true }).uncheck();
  expect(reads.length).toBe(initialReads);
  await page.getByRole("button", { name: "전체 보기", exact: true }).click();
  await expect(page).toHaveURL(/mapList=all/);
  await expect(first).toBeChecked();
  await expect(page.getByRole("button", { name: "지도 밖 셋째", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "지도 안 보기", exact: true }).click();
  await expect(page).not.toHaveURL(/mapList=all/);
  await move(page, [37.49, 126.99, 37.52, 127.02]);
  await expect(header).toBeVisible();
  await expect(first).toBeChecked();
  if (width === 390) {
    const settings = page.getByLabel("지도 화면 설정", { exact: true });
    const modes = page.getByLabel("지도 업무 패널", { exact: true });
    await settings.click();
    await modes.getByRole("button", { name: "지도만", exact: true }).click();
    await settings.click();
    await expect(header).toBeHidden();
    await settings.click();
    await modes.getByRole("button", { name: "영업", exact: true }).click();
    await settings.click();
    await expect(header).toBeVisible();
    await expect(first).toBeChecked();
  }
  const secondRow = page.getByRole("button", { name: "지도 안 둘째", exact: true });
  const pin = page.locator('[data-map-fixture="37.51"]');
  await expect(pin).toContainText("기존 거래처", { timeout: 20000 });
  await expect(page.locator('[data-map-fixture="37.5"]')).toContainText("카카오 가입 · 첫 주문 전");
  await page.screenshot({ path: testInfo.outputPath(`cx-m4-${width}.png`) });
  await page.locator('[data-map-fixture="37.51"]').dispatchEvent("click");
  await expect(secondRow).toBeInViewport();
  await expect(page.getByRole("checkbox", { name: "지도 안 둘째 선택" }).locator("../..")).toHaveClass(/bg-teal-50/);
  await page.getByRole("button", { name: "전체 보기", exact: true }).click();
  await page.reload();
  await expect(page).toHaveURL(/panel=salesLead/);
  await expect(page).toHaveURL(/mapList=all/);
  await openSales();
  await expect(page.getByRole("button", { name: "지도 안 보기", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "지도 밖 셋째", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath(`viewport-${width}.png`) });
  await page.getByRole("button", { name: "지도 안 보기", exact: true }).click();
  await page.getByRole("navigation", { name: "지도 통합 탐색" }).getByRole("button", { name: /^거래처 / }).click();
  await expect(page.getByText(/지도 안 .* · 전체 .*곳/)).toBeVisible();
  await move(page, [35.1, 129.0, 35.2, 129.1]);
  await expect(page.getByText(/지도 안 0곳 · 전체 [1-9]/)).toBeVisible();
  await page.getByRole("button", { name: "전체 보기", exact: true }).click();
  await expect(page.getByRole("button", { name: "지도 안 보기", exact: true })).toBeVisible();
});
