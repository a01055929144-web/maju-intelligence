import { expect, test } from "@playwright/test";

const companyId = "00000000-0000-4000-8000-000000000001";
test.skip(!(process.env.FEATURE_PROMOTION_AUDIENCE_COMPANY_IDS || "").split(",").includes(companyId), "Run with PROMOTION_AUDIENCE enabled for the synthetic company");

for (const width of [1440, 390]) test(`promotion exclusion picker filters by manager and vehicle at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1000 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();

  const promotionId = "30000000-0000-4000-8000-000000000001";
  const customerId = "20000000-0000-4000-8000-000000000001";
  const product = { id: "10000000-0000-4000-8000-000000000001", name: "합성 행사 상품", displayName: "합성 행사 상품", taxType: "exempt" };
  const promotion = { id: promotionId, productId: product.id, name: product.name, displayName: product.name, startsOn: "2026-01-01", endsOn: "2099-12-31", cost: 800, margin: 25, price: 1000, stock: 30, perStoreLimit: 5, allowSheet: true, badge: "행사", revision: 2, taxType: "exempt" };
  let savedAudience = false;
  let audienceWrite: Record<string, unknown> | null = null;

  await page.route("**/api/price-sheets/folder-order*", route => route.fulfill({ json: { folders: [] } }));
  await page.route("**/api/pricing-documents*", async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/catalog-index")) return route.fulfill({ json: { items: [] } });
    const body = route.request().method() === "POST" ? route.request().postDataJSON() : {};
    const action = body.action || url.searchParams.get("action") || "list";
    if (action === "promotions") return route.fulfill({ json: { result: [promotion], manager: true } });
    if (action === "catalog") return route.fulfill({ json: { result: { items: [product], total: 1 }, manager: true } });
    if (action === "save-promotion") { promotion.revision += 1; return route.fulfill({ json: { result: { revision: promotion.revision }, manager: true } }); }
    return route.fulfill({ json: { result: [], manager: true } });
  });
  await page.route("**/api/pricing-documents/catalog-index*", route => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/promotion-audience*", async route => {
    const url = new URL(route.request().url());
    if (route.request().method() === "POST") {
      audienceWrite = route.request().postDataJSON(); savedAudience = true;
      return route.fulfill({ json: { revision: promotion.revision + 1, audience: "except", targets: 1 } });
    }
    if (url.searchParams.get("filters") === "1") return route.fulfill({ json: {
      summary: [], templates: [], grades: [], filters: { managers: ["김담당", "박담당"], vehicles: ["1호차", "2호차"] }, customers: [],
      selected: savedAudience ? { customers: [{ id: customerId, name: "합성 제외 매장" }], templateIds: [], gradeIds: [] } : null,
    } });
    if (url.searchParams.get("manager") === "김담당" && url.searchParams.get("vehicle") === "1호차") return route.fulfill({ json: { summary: [], templates: [], grades: [], customers: [{ id: customerId, name: "합성 제외 매장", manager: "김담당", vehicle: "1호차" }], selected: null } });
    return route.fulfill({ json: { summary: savedAudience ? [{ promotionId, audience: "except", customers: 1, templates: 0, grades: 0 }] : [], templates: [], grades: [], customers: [], selected: null } });
  });

  await page.goto(`/revenue/pricing/promotions?companyId=${companyId}`);
  await page.getByRole("button", { name: "수정", exact: true }).click();
  const drawer = page.getByRole("region", { name: "행사 수정", exact: true });
  await drawer.getByRole("radio", { name: "선택 매장 제외", exact: true }).check();
  await drawer.getByLabel("담당자 필터", { exact: true }).selectOption("김담당");
  await drawer.getByLabel("호차 필터", { exact: true }).selectOption("1호차");
  await drawer.getByRole("button", { name: /합성 제외 매장/ }).click();
  await expect(drawer).toContainText("저장 전 제외 대상 1개");
  await drawer.getByRole("button", { name: "저장", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "제외 대상 1개 확인", exact: true });
  await expect(confirm).toContainText("선택한 거래처 1곳");
  await confirm.getByRole("button", { name: "확인하고 저장", exact: true }).click();
  await expect(drawer).not.toBeVisible();
  await expect(page.getByText("제외: 매장 1", { exact: true })).toBeVisible();
  expect(audienceWrite).toMatchObject({ companyId, promotionId, audience: "except", targets: [{ kind: "customer", id: customerId }] });

  await page.getByRole("button", { name: "수정", exact: true }).click();
  await expect(page.getByRole("region", { name: "행사 수정", exact: true }).getByRole("radio", { name: "선택 매장 제외", exact: true })).toBeChecked();
  await expect(page.getByRole("button", { name: "합성 제외 매장 빼기", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
});
