import { expect, test } from "@playwright/test";

test("재고 미연결 전표번호로 연결된 매입·매출전표를 찾는다", async ({ page }) => {
  const purchase = { id: "00000000-0000-4000-8000-000000000006", document_number: "PU-2026-000001",
    document_date: "2026-12-03", partner_name_snapshot: "합성 매입처", resolveStatus: "unmapped", lineCount: 1 };
  const sale = { id: "00000000-0000-4000-8000-000000000007", document_number: "SA-2026-000001",
    document_date: "2026-12-03", partner_name_snapshot: "합성 매출처", resolveStatus: "no_conversion", lineCount: 1 };

  expect((await page.request.post("/api/customer/login", {
    data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" },
  })).ok()).toBeTruthy();
  await page.route("**/api/inventory?**", (route) => {
    const mode = new URL(route.request().url()).searchParams.get("mode");
    return route.fulfill({ json: { items: mode === "issues" ? [purchase, sale] : [], nextCursor: null, nextPage: null } });
  });
  await page.route(/\/api\/business-documents(?:\?|$)/, (route) => {
    const options = new URL(route.request().url()).searchParams.get("mode") === "options";
    return route.fulfill({ json: options ? { customers: [], suppliers: [], products: [], supplierProducts: [] } : { items: [] } });
  });

  await page.goto("/operations/inventory");
  await page.getByRole("button", { name: "미연결", exact: true }).click();
  for (const document of [purchase, sale]) {
    const link = page.getByRole("link", { name: `${document.document_number} 원전표 열기`, exact: true });
    await expect(link).toHaveAttribute("href", `/operations/documents?documentId=${document.id}`);
  }
  await page.getByRole("link", { name: "PU-2026-000001 원전표 열기", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/operations/documents\\?documentId=${purchase.id}$`));
});
