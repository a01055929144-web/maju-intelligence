import { installKakaoMapStub } from "./helpers/kakao-map-stub";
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

for (const width of [1440, 390]) test(`CX-R1 지도 행정동을 골라 같은 구의 리드만 영업 동선에 담는다 (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();

  await installKakaoMapStub(page);
  await page.route("https://**/*", (route) => route.abort());
  await page.route("**/api/customers/coordinates", (route) => route.abort());
  // 지도는 leadPeriod 대신 개업일·인허가일로 신규 레이어를 판단한다. 양쪽 날짜가 비면 영업으로 분류된다.
  const openDate = new Date().toISOString().slice(0, 10);
  const rows = ["가람동", "가람동", "나래읍", "다솔면", "", "가람동"].map((administrativeDong, index) => ({
    ...lead(index + 1, `합성 리드 ${index + 1}`, "한식"),
    administrativeDong,
    openDate,
    address: index === 5 ? "다른구" : "새빛구",
    latitude: 37.52 + index / 1000
  }));
  await page.route(/\/api\/leads\/permits\?/, (route) => route.fulfill({
    json: { leads: rows, total: rows.length, salesRegionsConfigured: true }
  }));
  const previews: unknown[] = [];
  await page.route("**/api/leads/sales-route-plan**", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { enabled: true, members: [], areas: [] } });
    const body = route.request().postDataJSON();
    expect(body.action).toBe("preview");
    previews.push(body);
    return route.fulfill({ json: { available: 0, skippedRecent: 2, visits: [], totalMeters: 0 } });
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
  const region = page.getByTitle("영업 지역");
  await expect(page.getByText("필터 결과 6곳", { exact: false }).first()).toBeAttached();
  await region.click();
  await page.getByRole("checkbox", { name: /새빛구/ }).check();
  await page.getByRole("button", { name: "적용", exact: true }).click();
  const dong = width === 390
    ? page.locator("select:visible").filter({ has: page.locator('option[value="가람동"]') })
    : page.getByRole("combobox", { name: "동·읍·면" });
  await expect(dong.locator("option")).toHaveCount(4);
  await expect(page.getByText("필터 결과 5곳", { exact: false }).first()).toBeAttached();
  await page.evaluate(() => {
    type Bounds = { getSouthWest(): { getLat(): number }; getNorthEast(): { getLat(): number } };
    const sdk = window as unknown as { kakao: { maps: { Map: { prototype: { setBounds(bounds: Bounds): void } } } } };
    const prototype = sdk.kakao.maps.Map.prototype;
    const original = prototype.setBounds;
    prototype.setBounds = function (bounds) {
      original.call(this, bounds);
      document.documentElement.dataset.dongBounds = [bounds.getSouthWest().getLat(), bounds.getNorthEast().getLat()].join(",");
    };
  });
  for (const [value, count] of [["나래읍", 1], ["다솔면", 1], ["가람동", 2]] as const) {
    await dong.selectOption(value);
    await expect(page.getByText(`필터 결과 ${count}곳`, { exact: false }).first()).toBeAttached();
  }
  const selected = rows.slice(0, 2);
  const fallback = page.getByText(/^지도를 불러오지 못했습니다/);
  await expect(fallback.or(page.locator("[data-map-fixture]")).first()).toBeAttached();
  if (await fallback.count()) {
    // 키 없는 CI에서는 SDK가 시작되지 않는다. 제품에 시험용 키나 속성을 추가하지 않고
    // 대체 화면의 React 상위 지도에 실제로 전달된 맞춤 요청과 마커를 대조한다.
    const fit = await page.getByTitle("전체화면 지도").first().evaluate((element) => {
      type Marker = { id: string; lat: number; lng: number };
      type Parent = { return: Parent | null; memoizedProps?: { fitMarkersRequest?: { ids: string[] }; markers?: Marker[] } };
      const key = Object.keys(element).find((name) => name.startsWith("__reactFiber$"));
      if (!key) throw new Error("지도 요청 관찰 지점 없음");
      let fiber = (element as unknown as Record<string, Parent>)[key] as Parent | null;
      while (fiber) {
        const props = fiber.memoizedProps;
        if (props?.fitMarkersRequest && props.markers) {
          return props.fitMarkersRequest.ids.map((id) => {
            const marker = props.markers?.find((candidate) => candidate.id === id);
            return [id, marker?.lat, marker?.lng];
          });
        }
        fiber = fiber.return;
      }
      throw new Error("지도에 동 맞춤 요청이 전달되지 않았습니다.");
    });
    expect(fit).toEqual(selected.map((row) => [row.id, row.latitude, row.longitude]));
  } else {
    await expect(page.locator("html")).toHaveAttribute("data-dong-bounds", selected.map((row) => row.latitude).join(","));
  }
  await page.getByRole("button", { name: "이 동 리드만 담기" }).click();
  const dialog = page.getByRole("dialog", { name: "지도 리드 동선" });
  await expect(dialog).toContainText("새빛구 가람동 · 지도에서 선택한 리드 2곳");
  await dialog.getByRole("button", { name: "동선 미리보기" }).click();
  await expect.poll(() => previews).toEqual([expect.objectContaining({
    area: "새빛구", dongs: ["가람동"], mapLeadIds: expect.arrayContaining(rows.slice(0, 2).map((row) => row.id))
  })]);
  expect((previews[0] as { mapLeadIds: string[] }).mapLeadIds).toHaveLength(2);
  await dialog.getByRole("button", { name: "닫기", exact: true }).click();
  await region.click();
  await page.getByRole("button", { name: "전체 해제", exact: true }).click();
  await page.getByRole("button", { name: "적용", exact: true }).click();
  await expect(dong).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  if (width === 390) await page.getByRole("button", { name: "메뉴 열기", exact: true }).click();
  const nav = page.getByRole("navigation", { name: "주요 작업공간" });
  const salesMenu = nav.locator("details").filter({ has: page.locator('a[href="/leads"]') }).first();
  if (await salesMenu.count() && await salesMenu.getAttribute("open") === null) await salesMenu.locator("summary").click();
  await nav.locator('a[href="/leads"]').click();
  await expect(page).toHaveURL(/\/leads(\?|$)/);
  await expect(page.getByRole("button", { name: "현재 페이지 선택", exact: true })).toBeVisible();
});
