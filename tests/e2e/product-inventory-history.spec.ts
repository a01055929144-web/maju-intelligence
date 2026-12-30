import { expect, test } from "@playwright/test";

for (const width of [1440, 390]) {
  test(`product inventory history links only movements with source vouchers without page overflow at ${width}px`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, viewport: { width, height: width === 390 ? 844 : 900 } });
    try {
      const login = await context.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } });
      expect(login.ok()).toBeTruthy();
      const page = await context.newPage();
      const purchaseId = "00000000-0000-4000-8000-000000000006";
      const saleId = "00000000-0000-4000-8000-000000000007";
      await page.route("**/api/inventory?mode=conversions&**", (route) => route.fulfill({ json: {
        conversions: [
          { unit_name: "BOX", is_base: false, is_confirmed: true },
          { unit_name: "낱개", is_base: true, is_confirmed: true },
        ],
      } }));
      await page.route("**/api/inventory?mode=movements&**", (route) => route.fulfill({ json: {
        movements: [
          { id: "purchase", movement_type: "purchase_in", business_date: "2026-12-03", quantity_delta: 20,
            source_document_id: purchaseId, source_document_number_snapshot: "PU-2026-000001" },
          { id: "sale", movement_type: "sale_out", business_date: "2026-12-03", quantity_delta: -3, store_name: "테스트 한식당",
            source_document_id: saleId, source_document_number_snapshot: "SA-2026-000001" },
          { id: "unlinked", movement_type: "adjustment", business_date: "2026-12-03", quantity_delta: 1,
            source_document_id: null, source_document_number_snapshot: "이전 전표번호" },
        ],
      } }));
      await page.goto("/revenue/products", { waitUntil: "commit" });
      await expect(page.getByText("깐양파").first()).toBeVisible();
      await page.getByRole("button", { exact: true, name: "기록" }).first().click({ timeout: 10_000 });
      await expect(page.getByRole("heading", { name: /재고 이동 기록/ })).toBeVisible();
      await expect(page.getByText("테스트 한식당", { exact: true })).toBeVisible();
      await expect(page.getByText(/출고 매장/).first()).toBeVisible();
      await expect(page.getByText("+20 낱개", { exact: true })).toBeVisible();
      await expect(page.getByText("-3 낱개", { exact: true })).toBeVisible();
      const purchaseLink = page.getByRole("link", { name: "PU-2026-000001 원전표 열기", exact: true });
      const saleLink = page.getByRole("link", { name: "SA-2026-000001 원전표 열기", exact: true });
      await expect(purchaseLink).toHaveAttribute("href", new RegExp(`/operations/documents\\?documentId=${purchaseId}(?:&|$)`));
      await expect(saleLink).toHaveAttribute("href", new RegExp(`/operations/documents\\?documentId=${saleId}(?:&|$)`));
      await expect(page.getByText("이전 전표번호", { exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: /이전 전표번호/ })).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(3);
      await (width === 390 ? saleLink : purchaseLink).click();
      await expect(page).toHaveURL((url) => url.pathname === "/operations/documents"
        && url.searchParams.get("documentId") === (width === 390 ? saleId : purchaseId));
    } finally {
      await context.close();
    }
  });
}

test("stocktake posts counts entered across product searches, including zero", async ({ page }) => {
  expect((await page.request.post("/api/customer/login", {
    data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" },
  })).ok()).toBeTruthy();

  const first = { id: "fixture-a", name: "합성 두부", baseUnit: "EA", onHand: 4 };
  const second = { id: "fixture-b", name: "합성 계란", baseUnit: "EA", onHand: 8 };
  await page.route("**/api/inventory**", (route) => {
    if (route.request().method() === "POST") return route.fulfill({ json: { stocktake: { id: "fixture-stocktake" } } });
    const query = new URL(route.request().url()).searchParams;
    if (query.get("mode") === "stocktake-products") {
      const item = query.get("search") === "계란" ? second : first;
      return route.fulfill({ json: { products: [item] } });
    }
    return route.fulfill({ json: { items: [], nextCursor: null, products: [], conversions: [] } });
  });

  await page.goto("/operations/inventory");
  await page.getByRole("button", { name: "재고 실사", exact: true }).click();
  await expect(page.getByText(first.name)).toBeVisible();
  await page.getByPlaceholder("실사 수량").fill("0");
  await page.getByPlaceholder("품목명·품목코드 검색", { exact: true }).fill("계란");
  await expect(page.getByText(second.name)).toBeVisible();
  await expect(page.getByText(first.name)).toHaveCount(0);
  await page.getByPlaceholder("실사 수량").fill("7");
  await page.getByPlaceholder("실사 사유 (필수)").fill("합성 실사");
  await page.getByRole("button", { name: "실사 게시", exact: true }).click();

  const dialog = page.getByRole("dialog", { name: "재고 실사 게시" });
  await expect(dialog).toContainText("상품 2개의 실사");
  const submission = page.waitForRequest((request) => request.method() === "POST"
    && new URL(request.url()).pathname === "/api/inventory");
  await dialog.getByRole("button", { name: "게시", exact: true }).click();
  expect((await submission).postDataJSON()).toMatchObject({
    action: "stocktake",
    lines: [{ productId: first.id, countedQuantity: 0 }, { productId: second.id, countedQuantity: 7 }],
  });
});
