import { expect, test } from "@playwright/test";

const now = "2026-11-20T00:00:00.000Z";
const makeLead = (index: number, email = "") => ({
  id: `30000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
  businessName: `합성채널식당 ${index}`,
  address: `서울 중구 가짜로 ${index}`,
  phone: "",
  instagramUrl: `https://instagram.com/fake-${index}`,
  email,
  isActive: true,
  leadPeriod: "new",
  openDate: "2020-01-01",
  industryPrimary: "한식",
  industryTags: [],
  isTargetIndustry: true,
  isTemporaryOperation: false,
  isTemporaryOperationSuspected: false,
  isDuplicate: false,
  nextActionReasons: [],
  scoreTotal: 50,
  scoreBreakdown: {},
  grade: "B",
  status: "신규",
  createdAt: now,
  updatedAt: now
});

async function login(page: import("@playwright/test").Page) {
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
}

for (const width of [1440, 390]) test(`연락 채널 필터는 회사 전체 페이지와 AND 조건을 맞춘다 (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await login(page);
  const firstPage = Array.from({ length: 50 }, (_, index) => makeLead(index + 1, index === 0 ? "owner@example.test" : ""));
  const secondPage = [makeLead(51)];
  const requestedPages: string[] = [];
  await page.route(/\/api\/leads\/permits\?/, (route) => {
    const url = new URL(route.request().url());
    const channel = url.searchParams.get("contactChannel");
    if (!channel) return route.fulfill({ json: { leads: [firstPage[0]], total: 51, salesRegionsConfigured: true } });
    requestedPages.push(`${channel}:${url.searchParams.get("page")}:${url.searchParams.get("pageSize")}`);
    return route.fulfill({ json: { leads: url.searchParams.get("page") === "2" ? secondPage : firstPage, page: Number(url.searchParams.get("page")), pageSize: 50, total: 51, salesRegionsConfigured: true } });
  });
  await page.route(/\/api\/leads\/favorites\?/, (route) => route.fulfill({ status: 404, json: { message: "not found" } }));

  await page.goto("/leads?type=keyword");
  await page.getByRole("button", { name: "인스타 있음" }).click();
  await expect.poll(() => requestedPages).toContain("instagram:1:50");
  await expect.poll(() => requestedPages).toContain("instagram:2:50");
  await page.getByRole("button", { name: /필터 더보기/ }).click();
  await page.getByLabel("이메일", { exact: true }).check();
  await expect(page.getByText("1-1 / 1곳", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "현재 페이지 선택" }).click();
  await expect(page.getByText("선택 1곳", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test("연락 채널 회사 전체 조회의 빈 상태와 오류를 안내한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await login(page);
  let fail = false;
  await page.route(/\/api\/leads\/permits\?/, (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.has("contactChannel") && fail) return route.fulfill({ status: 500, json: { message: "fake failure" } });
    return route.fulfill({ json: { leads: url.searchParams.has("contactChannel") ? [] : [makeLead(1)], total: url.searchParams.has("contactChannel") ? 0 : 1, salesRegionsConfigured: true } });
  });
  await page.route(/\/api\/leads\/favorites\?/, (route) => route.fulfill({ status: 404, json: { message: "not found" } }));

  await page.goto("/leads?type=keyword");
  await page.getByRole("button", { name: "인스타 있음" }).click();
  await expect(page.getByText("현재 조건에 맞는 리드가 없습니다.")).toBeVisible();
  fail = true;
  await page.getByRole("button", { name: "인스타 있음" }).click();
  await page.getByRole("button", { name: "인스타 있음" }).click();
  await expect(page.getByText("신규 리드를 불러오지 못했습니다.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

for (const width of [1440, 390]) test(`CX-R2 지역 뒤 동 건수순·필터·지역 변경 초기화 (${width}px)`, async ({ page }) => {
  const regionA = "서울 중구", regionB = "부산 중구";
  // Sparse-first input catches alphabetical/input-order sorting. The second
  // region deliberately shares a dong name: resetting cannot rely on a missing option.
  const fixture = [
    { region: regionA, dong: "가상동" },
    { region: regionA, dong: "늘봄동" },
    { region: regionA, dong: "늘봄동" },
    { region: regionA, dong: "늘봄동" },
    { region: regionA, dong: "새빛동" },
    { region: regionA, dong: "새빛동" },
    { region: regionA, dong: undefined },
    { region: regionB, dong: "늘봄동" },
    { region: regionB, dong: "푸른동" },
  ].map((item, index) => ({
    ...makeLead(index + 1), address: `${item.region} 합성전용주소`, phone: "", instagramUrl: "",
    openDate: new Date().toISOString().slice(0, 10), administrativeDong: item.dong,
  }));
  await page.setViewportSize({ width, height: 900 });
  await login(page);
  const regions: string[] = [];
  await page.route(/\/api\/leads\/permits\?/, route => {
    const region = new URL(route.request().url()).searchParams.get("region") || "";
    regions.push(region);
    // This models only server region selection. No dong filtering in the mock:
    // the actual PermitLeadsView must narrow the supplied region's rows itself.
    const selected = region ? fixture.filter(lead => lead.address.startsWith(`${region} `)) : fixture;
    return route.fulfill({ json: { leads: selected, total: selected.length, salesRegionsConfigured: true } });
  });
  await page.route(/\/api\/leads\/favorites\?/, route => route.fulfill({ json: { favorites: [] } }));
  await page.route(/\/api\/store-signups(\?|$)/, route => route.fulfill({ json: { newCount: 0, leads: {} } }));
  await page.goto("/leads");
  const region = page.getByRole("combobox", { name: "영업 지역", exact: true });
  const dong = page.getByRole("combobox", { name: "동·읍·면", exact: true });
  const displayedNames = async () => {
    const visible = await Promise.all(fixture.map(async lead =>
      await page.getByRole("checkbox", { name: `${lead.businessName} 선택`, exact: true }).isVisible() ? lead.businessName : null));
    return visible.filter(name => name !== null);
  };
  const names = (items: typeof fixture) => items.map(lead => lead.businessName);
  await expect.poll(displayedNames).toEqual(names(fixture));
  await expect(dong).toHaveCount(0);

  await region.selectOption(regionA);
  await expect.poll(displayedNames).toEqual(names(fixture.slice(0, 7)));
  await expect(dong).toBeVisible();
  await expect(dong).toHaveValue("");
  await expect.poll(() => dong.locator("option").allTextContents()).toEqual([
    "동·읍·면 전체", "늘봄동 (3)", "새빛동 (2)", "가상동 (1)",
  ]);
  // The address's 구 is not an administrative_dong; unknown dong is not invented.
  await expect(dong.locator('option[value="중구"]')).toHaveCount(0);
  await dong.selectOption("늘봄동");
  await expect.poll(displayedNames).toEqual(names(fixture.slice(1, 4)));
  await expect(dong).toHaveValue("늘봄동");

  await region.selectOption(regionB);
  await expect.poll(displayedNames).toEqual(names(fixture.slice(7)));
  await expect(dong).toHaveValue("");
  await expect.poll(() => dong.locator("option").allTextContents()).toEqual([
    "동·읍·면 전체", "늘봄동 (1)", "푸른동 (1)",
  ]);
  await dong.selectOption("푸른동");
  await expect.poll(displayedNames).toEqual(names(fixture.slice(8)));
  await region.selectOption("");
  await expect(dong).toHaveCount(0);
  await expect.poll(displayedNames).toEqual(names(fixture));
  await region.selectOption(regionA);
  await expect(dong).toHaveValue("");
  await expect.poll(displayedNames).toEqual(names(fixture.slice(0, 7)));
  expect(regions).toContain(regionA);
  expect(regions).toContain(regionB);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
