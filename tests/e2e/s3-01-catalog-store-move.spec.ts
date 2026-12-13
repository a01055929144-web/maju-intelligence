import { expect, test, type Browser } from "@playwright/test";

const companyId = "00000000-0000-4000-8000-000000000001";
const sourceCatalog = "60000000-0000-4000-8000-000000000001";
const targetCatalog = "60000000-0000-4000-8000-000000000002";

async function customerContext(browser: Browser) {
  const context = await browser.newContext({ baseURL: `http://127.0.0.1:${process.env.PLAYWRIGHT_PORT || 3100}`, viewport: { width: 1440, height: 900 } });
  const login = await context.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } });
  expect(login.ok()).toBeTruthy();
  return context;
}

test("S3-01 moves selected stores in 100-row batches and exposes a partial failure", async ({ browser }) => {
  const context = await customerContext(browser);
  try {
    const page = await context.newPage();
    const assignments: Array<{ companyId: string; customerIds: string[]; templateId: string | null }> = [];
    const stores = Array.from({ length: 101 }, (_, index) => ({
      id: `70000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      name: `합성 매장 ${index + 1}`,
      templateId: sourceCatalog,
      gradeId: null,
    }));
    await page.route("**/api/price-sheets?*", (route) => route.fulfill({ json: { groups: [], categories: [], items: [], defaultMargin: 20, defaultRounding: 10, pendingCount: 0, total: 0, page: 1, pageSize: 50, lastBatch: null, restored: false } }));
    await page.route("**/api/price-sheets/folder-order?*", (route) => route.fulfill({ json: { order: [] } }));
    await page.route("**/api/margin-templates?*", (route) => route.fulfill({ json: { templates: [
      { id: sourceCatalog, name: "합성 기존", margin: 20, rounding: 10, categories: [] },
      { id: targetCatalog, name: "합성 이동", margin: 25, rounding: 10, categories: [] },
    ] } }));
    await page.route("**/api/margin-templates/customers?*", (route) => route.fulfill({ json: { customers: stores } }));
    await page.route("**/api/margin-templates/customers", async (route) => {
      const body = route.request().postDataJSON() as { companyId: string; customerIds: string[]; templateId: string | null };
      assignments.push(body);
      await route.fulfill({ json: { ok: true, updated: assignments.length === 1 ? body.customerIds.length : 0 } });
    });
    await page.route("**/api/store-grades?*", (route) => route.fulfill({ json: { grades: [] } }));

    await page.goto("/revenue/pricing/catalog?view=stores", { waitUntil: "domcontentloaded" });
    await page.getByLabel("연결할 카탈로그").selectOption(targetCatalog);
    await page.getByRole("checkbox", { name: "걸러진 101줄 전체 선택" }).check();
    await page.getByRole("button", { name: "선택한 매장 연결" }).click();
    await page.getByRole("dialog", { name: "카탈로그 바꾸기 확인" }).getByRole("button", { name: "바꾸기" }).click();

    await expect(page.getByRole("status")).toContainText("100곳을 '합성 이동'(으)로 바꿨고 1곳은 바뀌지 않았습니다");
    await expect(page.getByRole("alert").filter({ hasText: "선택한 매장 일부가 바뀌지 않았습니다" })).toBeVisible();
    expect(assignments.map(({ customerIds }) => customerIds.length)).toEqual([100, 1]);
    expect(assignments.flatMap(({ customerIds }) => customerIds)).toEqual(stores.map(({ id }) => id));
    expect(assignments[0]).toMatchObject({ companyId, templateId: targetCatalog });
  } finally {
    await context.close();
  }
});
