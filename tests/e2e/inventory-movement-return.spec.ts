import { expect, test } from "@playwright/test";

test("mobile inventory restores the product and stock filter after viewing its voucher", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", {
    data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" },
  })).ok()).toBeTruthy();

  const documentId = "00000000-0000-4000-8000-000000000007";
  const item = {
    id: "fixture-item", code: "SYN-ITEM", name: "합성 두부", baseUnit: "EA", onHand: -3,
    inventoryValue: 0, averageUnitCost: null, negativeCostEstimate: false, safetyStock: 0, trackingEnabled: true,
  };
  await page.route("**/api/inventory?**", (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("mode") === "movements") {
      expect(params.get("productId")).toBe(item.id);
      return route.fulfill({ json: { movements: [{
        id: "fixture-movement", business_date: "2026-12-03", movement_type: "sale_out",
        quantity_delta: -3, source_document_id: documentId, source_document_number_snapshot: "SYN-S-01",
      }] } });
    }
    const matched = params.get("search") === "두부" && params.get("filter") === "negative";
    return route.fulfill({ json: { items: matched ? [item] : [], nextCursor: null } });
  });

  await page.goto("/operations/inventory");
  const search = page.getByPlaceholder("품목명·품목코드·구분 검색");
  await search.fill("두부");
  await page.getByRole("button", { name: "마이너스" }).click();
  await page.getByText(item.name, { exact: true }).click();
  const voucher = page.getByRole("link", { name: "SYN-S-01 원전표 열기" });
  await voucher.click();
  await expect(page).toHaveURL(new RegExp(`/operations/documents\\?documentId=${documentId}`));
  await page.goBack();
  await expect(page).toHaveURL(/\/operations\/inventory$/);
  await expect(page.getByRole("heading", { name: item.name })).toBeVisible();
  await expect(voucher).toBeVisible();
  await page.getByRole("button", { name: "닫기", exact: true }).click();
  await expect(search).toHaveValue("두부");
  await expect(page.getByText(item.name, { exact: true })).toBeVisible();
});
