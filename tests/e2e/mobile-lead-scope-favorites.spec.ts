import { expect, test } from "@playwright/test";

const now = "2026-12-15T00:00:00.000Z";
const matchedId = "30000000-0000-4000-8000-000000000141";
const otherId = "30000000-0000-4000-8000-000000000142";
const base = {
  createdAt: now, grade: "B", industryTags: [], isActive: true, isDuplicate: false,
  isTargetIndustry: true, isTemporaryOperation: false, isTemporaryOperationSuspected: false,
  latitude: 37.56, leadPeriod: "new", longitude: 126.98, nextActionReasons: [],
  openDate: "2026-12-15", scoreBreakdown: {}, scoreTotal: 50, status: "신규", updatedAt: now
};
const matched = { ...base, address: "서울 중구 합성로 141", businessName: "합성 한식 매장", id: matchedId, industryPrimary: "한식" };
const other = { ...base, address: "서울 강남구 합성로 142", businessName: "합성 카페 매장", id: otherId, industryPrimary: "카페" };

test("모바일 지역·업종은 목록과 지도에 같은 리드를 남기고 ★를 회사 공유 상태로 바꾼다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", {
    data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" }
  })).ok()).toBeTruthy();

  const requestedScopes: string[] = [];
  await page.route(/\/api\/leads\/permits\?/, (route) => {
    const url = new URL(route.request().url());
    const region = url.searchParams.get("region") || "";
    const industry = url.searchParams.get("industry") || "";
    requestedScopes.push(`${region}|${industry}`);
    const leads = region === "서울 중구" && industry === "한식" ? [matched] : [matched, other];
    return route.fulfill({ json: { leads, salesAreas: [], salesRegionsConfigured: false } });
  });

  const starred = new Set<string>();
  await page.route(/\/api\/leads\/favorites\?/, (route) => route.fulfill({ json: {
    favorites: [...starred].map((leadId) => ({ leadId, starred: true, starredAt: now, starredByName: "합성 담당자", starredByUserId: null }))
  } }));
  await page.route(/\/api\/leads\/[^/?]+\/favorite$/, async (route) => {
    const leadId = route.request().url().split("/").at(-2)!;
    const body = route.request().postDataJSON() as { starred: boolean };
    if (body.starred) starred.add(leadId); else starred.delete(leadId);
    return route.fulfill({ json: { favorite: { leadId, starred: body.starred, starredAt: body.starred ? now : null, starredByName: body.starred ? "합성 담당자" : null, starredByUserId: null } } });
  });

  await page.goto("/mobile/map?fixture=m2&tab=new");
  // 12/26: 지도 화면의 지역·업종은 아래 시트 [필터] 안에 있다.
  await page.locator("#map-filters > summary").click();
  await page.getByLabel("지역", { exact: true }).selectOption("서울 중구");
  await page.getByLabel("업종", { exact: true }).selectOption("한식");
  const mapList = page.getByRole("dialog", { name: "지도 목록" });
  await expect(mapList.getByRole("button", { name: /합성 한식 매장/ })).toBeVisible();
  await expect(mapList.getByRole("button", { name: /합성 카페 매장/ })).toHaveCount(0);

  await page.goto("/mobile/leads?fixture=m2");
  const list = page.locator("#lead-list");
  // 12/26: 리드 화면은 [진행 중]으로 열린다 — 새로 연 매장은 [새 매장] 탭에서 본다.
  await list.locator('[aria-label="리드 탭"]').getByRole("button", { name: "새 매장", exact: true }).click();
  await expect(list.getByText("합성 한식 매장", { exact: true })).toBeVisible();
  await expect(list.getByText("합성 카페 매장", { exact: true })).toHaveCount(0);
  const favorite = list.getByRole("button", { name: "합성 한식 매장 팔로업 ★" });
  await expect(favorite).toBeVisible();
  await favorite.click();
  await expect(list.getByRole("button", { name: "합성 한식 매장 팔로업 해제" })).toHaveAttribute("aria-pressed", "true");

  expect(requestedScopes.filter((scope) => scope === "서울 중구|한식").length).toBeGreaterThanOrEqual(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
