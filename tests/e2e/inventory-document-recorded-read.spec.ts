import { expect, test } from "@playwright/test";

test("확정 전표가 재고 이동 전에는 반영 대기로 표시된다", async ({ page }) => {
  expect((await page.request.post("/api/customer/login", {
    data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" },
  })).ok()).toBeTruthy();

  const id = "00000000-0000-4000-8000-000000000006";
  const document = {
    id, documentType: "purchase", documentNumber: "PU-2026-000001", documentDate: "2026-12-03",
    status: "confirmed", supplierId: "fixture-partner", partnerName: "합성 매입처", totalAmount: 22000,
    taxAmount: 2000, createdAt: "2026-12-03T00:00:00Z", lines: [],
  };
  await page.route("**/api/business-documents**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/" + id)) return route.fulfill({ json: { document } });
    if (url.searchParams.get("mode") === "options") return route.fulfill({ json: {
      customers: [], suppliers: [{ id: "fixture-partner", name: "합성 매입처" }], products: [], supplierProducts: [],
    } });
    return route.fulfill({ json: { items: [document] } });
  });
  let recorded = false;
  await page.route("**/api/inventory/documents/**", (route) => route.fulfill({ json: {
    status: [{ resolve_status: recorded ? "ok" : "pending_application", line_count: 1 }],
  } }));

  await page.goto("/operations/documents");
  await page.getByRole("button", { name: "열기", exact: true }).click();
  await expect(page.getByText("반영 대기 1줄", { exact: true })).toBeVisible();
  await expect(page.getByText("반영 1줄", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "닫기", exact: true }).click();
  recorded = true;
  await page.getByRole("button", { name: "열기", exact: true }).click();
  await expect(page.getByText("반영 1줄", { exact: true })).toBeVisible();
});
