import { expect, test } from "@playwright/test";

for (const documentType of ["purchase", "sale"] as const) {
  test(`확정 ${documentType} 반품에서 원전표를 연다`, async ({ page }) => {
    expect((await page.request.post("/api/customer/login", {
      data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" },
    })).ok()).toBeTruthy();

    const originalId = "00000000-0000-4000-8000-000000000006";
    const returnId = "00000000-0000-4000-8000-000000000007";
    const original = {
      id: originalId, documentType, documentNumber: "SYN-ORIGINAL", documentDate: "2026-12-03",
      status: "confirmed", partnerName: "합성 거래처", totalAmount: 22000,
      taxAmount: 2000, createdAt: "2026-12-03T00:00:00Z", lines: [],
    };
    const returned = {
      ...original, id: returnId, documentType: `${documentType}_return`,
      documentNumber: "SYN-PARTIAL-RETURN", originalDocumentId: originalId, totalAmount: 11000,
    };
    await page.route("**/api/business-documents**", (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith("/" + returnId)) return route.fulfill({ json: { document: returned } });
      if (url.pathname.endsWith("/" + originalId)) return route.fulfill({ json: { document: original } });
      if (url.searchParams.get("mode") === "options") return route.fulfill({ json: {
        customers: [], suppliers: [], products: [], supplierProducts: [],
      } });
      return route.fulfill({ json: { items: [returned] } });
    });
    await page.route("**/api/inventory/documents/**", (route) => route.fulfill({ json: { status: [] } }));

    await page.goto("/operations/documents");
    await page.getByRole("button", { name: "열기", exact: true }).click();
    await expect(page.getByRole("heading", { name: returned.documentNumber })).toBeVisible();
    await page.getByRole("button", { name: "원전표 열기", exact: true }).click();
    await expect(page.getByRole("heading", { name: original.documentNumber })).toBeVisible();
    await expect(page.getByRole("heading", { name: returned.documentNumber })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "원전표 열기", exact: true })).toHaveCount(0);
  });
}
