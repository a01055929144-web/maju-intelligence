import { expect, test } from "@playwright/test";

for (const width of [1440, 390]) {
  test(`재고 이동 수량을 현재고와 같은 기본단위로 표시한다 (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 880 });
    expect((await page.request.post("/api/customer/login", {
      data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" },
    })).ok()).toBeTruthy();

    const purchase = { id: "purchase", movement_type: "purchase_in", business_date: "2026-12-03",
      source_document_id: "00000000-0000-4000-8000-000000000006",
      source_document_number_snapshot: "PU-2026-000001", quantity_delta: 20 };
    const sale = { id: "sale", movement_type: "sale_out", business_date: "2026-12-03",
      source_document_id: "00000000-0000-4000-8000-000000000007",
      source_document_number_snapshot: "SA-2026-000001", quantity_delta: -3 };
    await page.route("**/api/inventory?**", (route) => {
      const mode = new URL(route.request().url()).searchParams.get("mode");
      if (mode === "movements") return route.fulfill({ json: { movements: [purchase, sale] } });
      return route.fulfill({ json: { items: [{
        id: "synthetic-product", code: "FIXTURE-EA", name: "합성 상품", onHand: 17, baseUnit: "EA",
        averageUnitCost: 1000, inventoryValue: 17000, safetyStock: 0, trackingEnabled: true,
      }], nextCursor: null } });
    });

    await page.goto("/operations/inventory");
    await page.getByText("합성 상품", { exact: true }).click();
    await expect(page.getByText("현재고 17 EA", { exact: true })).toBeVisible();
    const purchaseRow = page.getByRole("link", { name: "PU-2026-000001 원전표 열기" }).locator("xpath=../..");
    const saleRow = page.getByRole("link", { name: "SA-2026-000001 원전표 열기" }).locator("xpath=../..");
    await expect(purchaseRow.getByText("+20 EA", { exact: true })).toBeVisible();
    await expect(saleRow.getByText("-3 EA", { exact: true })).toBeVisible();
  });
}
