import { expect, test } from "@playwright/test";

// 12/26 대표 "모바일이 어색하고 버벅거리고 버튼 이동이 불편": 휴대폰(390px) 리드 화면 고정값.
// - [진행 중]으로 열린다 · 탭 칩 5개가 한 줄에 다 보인다(가로 넘침 없음) · 첫 매장 카드가 화면 위쪽에 보인다
// - 위쪽 "현장 기록" 큰 버튼은 없다(가운데 카메라와 같음) · 정렬·지역·업종은 [필터] 안
const recent = new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10);
const lead = (index: number, extra: Record<string, unknown> = {}) => ({
  address: `서울 중구 합성로 ${index}`, businessName: `합성 매장 ${index}`, createdAt: `${recent}T00:00:00.000Z`, grade: "B",
  id: `30000000-0000-4000-8000-0000000002${String(index).padStart(2, "0")}`, industryPrimary: "한식", industryTags: [], isActive: true,
  isDuplicate: false, isTargetIndustry: true, isTemporaryOperation: false, isTemporaryOperationSuspected: false, latitude: 37.56,
  leadPeriod: "new", longitude: 126.98, nextActionReasons: [], openDate: recent, scoreBreakdown: {}, scoreTotal: 50 - index,
  status: "신규 수집", updatedAt: `${recent}T00:00:00.000Z`, ...extra
});

test("모바일 리드 화면은 진행 중으로 열리고 첫 카드가 위쪽에 보인다 (390px)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const leads = [lead(1, { administrativeDong: "합성동", lastContactAt: `${recent}T03:00:00.000Z`, status: "연락 완료" }), lead(2), lead(3, { status: "폐업 확인 필요" }), lead(4)];
  await page.route(/\/api\/leads\/permits\?/, (route) => route.fulfill({ json: { leads, salesAreas: [], salesRegionsConfigured: true } }));
  await page.route(/\/api\/leads\/favorites\?/, (route) => route.fulfill({ json: { favorites: [] } }));
  await page.goto("/mobile/leads?fixture=m2");

  const list = page.locator("#lead-list");
  const tabs = list.locator('[aria-label="리드 탭"]');
  await expect(tabs.getByRole("button", { name: "진행 중", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(list.getByText("합성 매장 1", { exact: true })).toBeVisible();
  await expect(list.getByText("합성 매장 2", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "현장 기록(사진·위치 남기기)" })).toHaveCount(0);
  await expect(list.getByLabel("지역", { exact: true })).toHaveCount(0);

  // 탭 칩 5개가 칩 줄 안에 다 들어간다.
  const row = await tabs.boundingBox();
  for (const name of ["전체", "새 매장", "진행 중", "기존", "리마인드"]) {
    const chip = await tabs.getByRole("button", { name, exact: true }).boundingBox();
    expect(chip!.x + chip!.width).toBeLessThanOrEqual(row!.x + row!.width + 1);
  }
  const firstCard = await list.getByText("합성 매장 1", { exact: true }).boundingBox();
  expect(firstCard!.y).toBeLessThan(330);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(list.getByText("오늘 연락 0곳", { exact: true })).toBeVisible();
    await expect(list.getByRole("group", { name: "리드 보기" }).getByRole("link", { name: "지도" })).toHaveAttribute("href", "/mobile/map");
    const search = list.getByLabel("리드 검색");
    await test.info().attach(`leads-${width}`, { body: await page.screenshot(), contentType: "image/png" });
    if (width === 390) await expect(list.getByText("연락 기록 보기", { exact: true }).first()).toBeInViewport();
    await search.fill("합성");
    await expect(list.getByText("합성 매장 1", { exact: true })).toBeVisible();
    expect(await list.evaluate(el => el.scrollWidth <= el.clientWidth)).toBeTruthy();
    if (width === 390) {
      expect((await search.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await expect(search).toHaveCSS("font-size", "15px");
    }
    await search.clear();
  }
  await page.setViewportSize({ width: 390, height: 844 });

  const filters = list.getByRole("button", { name: "정렬·지역·업종 필터" });
  await filters.click();
  const dong = list.getByRole("combobox", { name: "동·읍·면" });
  await dong.selectOption({ label: "합성동" });
  await tabs.getByRole("button", { name: "전체", exact: true }).click();
  await expect(list.getByText("합성 매장 2", { exact: true })).toHaveCount(0);
  await dong.selectOption("");
  await filters.click();
  // 새 매장: 폐업 확인 필요는 아래로.
  await tabs.getByRole("button", { name: "새 매장", exact: true }).click();
  const names = await list.locator("button").filter({ hasText: /^.*합성 매장 \d/ }).allInnerTexts();
  const order = names.map((text) => text.match(/합성 매장 (\d)/)?.[1]).filter(Boolean);
  expect(order.at(-1)).toBe("3");

  await list.getByRole("button", { name: "정렬·지역·업종 필터" }).click();
  await expect(list.getByLabel("지역", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

for (const width of [390, 1440]) test(`전체 목록 검색은 1만 건 중 현재 쪽만 조회하고 필터 변경 시 첫 쪽으로 돌아간다 ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const calls: string[] = [];
  await page.route(/\/api\/leads\/permits\?/, route => {
    const params = new URL(route.request().url()).searchParams;
    if (!params.has("pageSize")) return route.fulfill({ json: { leads: [], salesAreas: [], salesRegionsConfigured: true } });
    const current = Number(params.get("page"));
    const size = Number(params.get("pageSize"));
    expect(size).toBe(50);
    const total = params.has("q") ? 1 : params.has("workflow") ? 51 : 10000;
    calls.push([current, params.get("workflow"), params.get("q")].join(":"));
    const offset = (current - 1) * size;
    const leads = Array.from({ length: Math.min(size, total - offset) }, (_, i) => lead(offset + i + 1));
    return route.fulfill({ json: { total, leads } });
  });
  await page.route(/\/api\/leads\/favorites\?/, route => route.fulfill({ json: { favorites: [] } }));
  await page.goto("/mobile/leads?fixture=m2");
  await page.getByRole("button", { name: "전체 목록 검색" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("1쪽 · 총 10,000곳")).toBeVisible();
  expect(calls).toEqual(["1::"]);
  const next = sheet.getByRole("button", { name: "다음", exact: true });
  await next.click();
  await expect(sheet.getByRole("button", { name: /^합성 매장 51\D/ })).toBeVisible();
  await sheet.getByLabel("영업 단계").selectOption("active");
  await expect(sheet.getByText("1쪽 · 총 51곳")).toBeVisible();
  await next.click();
  await expect(sheet.getByText("2쪽 · 총 51곳")).toBeVisible();
  await expect(next).toBeDisabled();
  await sheet.getByLabel("전체 리드 상호 또는 전화 검색").fill("합성");
  await expect(sheet.getByText("1쪽 · 총 1곳")).toBeVisible();
  expect(calls).toEqual(["1::", "2::", "1:active:", "2:active:", "1:active:합성"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});
