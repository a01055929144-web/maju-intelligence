import { expect, test } from "@playwright/test";

const lead = (n: number, name: string, industryPrimary: string | null) => ({
  id: `30000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  businessName: name,
  isActive: true,
  address: `서울 중구 ${name}`,
  latitude: 37.56,
  longitude: 126.98,
  leadPeriod: "new",
  industryPrimary,
  industryTags: [],
  isTargetIndustry: true,
  isTemporaryOperation: false,
  isTemporaryOperationSuspected: false,
  isDuplicate: false,
  status: "신규",
  nextActionReasons: [],
  scoreTotal: 50,
  scoreBreakdown: {},
  grade: "B"
});

for (const width of [1440, 390]) test(`지도 업종 필터는 표와 같은 다중 선택·반복 industry 계약을 쓴다 (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();

  const requests: URL[] = [];
  await page.route(/\/api\/leads\/permits\?/, (route) => {
    const url = new URL(route.request().url());
    requests.push(url);
    const selected = url.searchParams.getAll("industry");
    const leads = [lead(1, "합성 한식 매장", "한식"), lead(2, "합성 분식 매장", "분식"), lead(3, "합성 미분류 매장", null)]
      .filter((item) => selected.length === 0 || selected.includes(item.industryPrimary || "미분류"));
    return route.fulfill({ json: { leads, total: leads.length, salesRegionsConfigured: true } });
  });
  await page.goto("/map");

  const mapSettings = page.locator('summary[aria-label="지도 화면 설정"]');
  if (width < 640) await mapSettings.click();
  const leadLayer = width < 640
    ? page.getByRole("button", { name: "전체 리드", exact: true })
    : page.getByRole("button", { name: /^신규 \d+/ }).and(page.locator("button:not([title])"));
  await leadLayer.click();
  if (width < 640) {
    await mapSettings.click();
    const mobileFilters = page.locator("#map-mobile-filters");
    const filterToggle = page.locator('button[aria-controls="map-mobile-filters"]');
    await expect(filterToggle).toBeVisible({ timeout: 5_000 });
    if ((await filterToggle.getAttribute("aria-expanded")) !== "true") await filterToggle.click();
    await expect(mobileFilters).toBeVisible();
  }
  const industryChip = page.getByTitle("업종");
  await expect(industryChip).toBeVisible();
  await industryChip.click();
  const choices = page.getByRole("group", { name: "업종 선택" });
  await choices.getByLabel("한식").check();
  await choices.getByLabel("미분류").check();
  const apply = page.getByRole("button", { name: "적용", exact: true });
  if (await apply.isVisible()) await apply.click();

  const selectedRequest = () => [...requests].reverse().find((url) => url.searchParams.getAll("industry").join("|") === "한식|미분류");
  await expect.poll(() => selectedRequest()?.searchParams.getAll("industry")).toEqual(["한식", "미분류"]);
  expect(selectedRequest()?.searchParams.get("mapStatus")).toBe("active");
  expect(selectedRequest()?.searchParams.getAll("mapIndustry")).toEqual([]);
  await page.waitForTimeout(300);
  await expect(industryChip).toContainText("한식 +1");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
});
