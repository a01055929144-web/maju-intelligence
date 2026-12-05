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
