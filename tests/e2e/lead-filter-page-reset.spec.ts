import { expect, test } from "@playwright/test";

const now = "2026-12-04T00:00:00.000Z";
const leads = Array.from({ length: 70 }, (_, index) => ({
  id: `30000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  businessName: `합성 식당 ${String(index + 1).padStart(2, "0")}`,
  address: index < 40 ? `서울 중구 가짜로 ${index + 1}` : `부산 중구 가짜로 ${index + 1}`,
  storeAreaSqm: index < 40 ? 80 : 20,
  isActive: true, leadPeriod: "new", openDate: "2026-12-01", industryPrimary: "한식", industryTags: [],
  isTargetIndustry: true, isTemporaryOperation: false, isTemporaryOperationSuspected: false, isDuplicate: false,
  nextActionReasons: [], scoreTotal: 50, scoreBreakdown: {}, grade: "B", status: "신규", createdAt: now, updatedAt: now,
}));

for (const width of [1440, 390]) test(`리드 2페이지 필터 변경 후 첫 페이지 복귀 (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route(/\/api\/leads\/permits\?/, route => route.fulfill({ json: { leads, salesRegionsConfigured: true } }));
  await page.route(/\/api\/leads\/favorites\?/, route => route.fulfill({ json: { favorites: leads.slice(0, 40).map(lead => ({ leadId: lead.id, starred: true, starredAt: now, starredByName: "합성 담당", starredByUserId: null })) } }));
  await page.route(/\/api\/store-signups(\?|$)/, route => route.fulfill({ json: { newCount: 40, leads: Object.fromEntries(leads.map((lead, index) => [lead.id, index < 40 ? "signed_up" : "ordering"])) } }));
  await page.goto("/leads");
  await expect(page.getByText("1 / 3", { exact: true })).toBeVisible();
  const secondPage = async () => { await page.getByRole("button", { name: "다음", exact: true }).click(); await expect(page.getByText("2 / 3", { exact: true })).toBeVisible(); };
  const firstPage = () => expect(page.getByText("1 / 2", { exact: true })).toBeVisible();

  await secondPage();
  await page.getByRole("button", { name: "★ 리드만 보기 (40)" }).click();
  await firstPage();
  await page.getByRole("button", { name: "★ 리드만 보기 (40)" }).click();

  await secondPage();
  await page.getByRole("button", { name: "가입 · 첫 주문 전", exact: true }).click();
  await firstPage();
  await page.getByRole("button", { name: "가입 · 첫 주문 전", exact: true }).click();

  await secondPage();
  await page.getByRole("combobox", { name: "영업 지역" }).selectOption("서울 중구");
  await firstPage();
  await page.getByRole("combobox", { name: "영업 지역" }).selectOption("");

  await secondPage();
  await page.getByTestId("lead-area-chip").click();
  await page.getByRole("button", { name: "면적 직접 입력" }).click();
  const minimum = page.getByRole("textbox", { name: "최소 면적(평)" });
  await minimum.fill("20");
  await minimum.blur();
  await firstPage();
});

test("영업 리드 상세 새 페이지에서 목록 복귀 시 검색·빠른 필터·선택을 유지한다", async ({ page }) => {
  const salesLeads = leads.slice(0, 2).map((lead) => ({ ...lead, openDate: undefined, leadPeriod: "recent", status: "신규 수집" }));
  await page.setViewportSize({ width: 390, height: 900 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route(/\/api\/leads\/permits\?/, route => route.fulfill({ json: { leads: salesLeads, salesRegionsConfigured: true } }));
  await page.goto("/leads?type=keyword");
  await page.getByPlaceholder("상호명·지역·전화·인스타 ID로 영업 후보 검색").fill("합성 식당");
  await page.getByRole("button", { name: "연락 안 한 곳", exact: true }).click();
  await page.getByRole("checkbox", { name: "합성 식당 01 선택" }).check({ timeout: 15_000 });
  await page.locator("tbody tr").filter({ hasText: "합성 식당 01" }).click();
  await page.getByRole("link", { name: "새 페이지에서 열기" }).click();
  await page.getByRole("button", { name: "목록으로 돌아가기" }).click();
  await expect(page.getByPlaceholder("상호명·지역·전화·인스타 ID로 영업 후보 검색")).toHaveValue("합성 식당");
  await expect(page.getByRole("button", { name: "연락 안 한 곳", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("checkbox", { name: "합성 식당 01 선택" })).toBeChecked();
});
