import { expect, test } from "@playwright/test";

test("취소 전표에서 매출과 반대분개가 포함된 원장 기간을 연다", async ({ page }) => {
  expect((await page.request.post("/api/customer/login", {
    data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" },
  })).ok()).toBeTruthy();

  const id = "00000000-0000-4000-8000-000000000007";
  const document = {
    id, documentType: "sale", documentNumber: "SYN-S-01", documentDate: "2026-12-03",
    status: "cancelled", customerId: "fixture-customer", partnerName: "합성 매출처",
    totalAmount: 6600, taxAmount: 600, createdAt: "2026-12-03T00:00:00Z",
    cancelledAt: "2026-12-03T15:30:00Z", lines: [],
  };
  await page.route("**/api/business-documents**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/" + id)) return route.fulfill({ json: { document } });
    if (url.searchParams.get("mode") === "options") return route.fulfill({ json: {
      customers: [{ id: "fixture-customer", name: "합성 매출처" }], suppliers: [], products: [], supplierProducts: [],
    } });
    return route.fulfill({ json: { items: [document] } });
  });
  await page.route("**/api/customers/**", (route) => route.fulfill({ json: { agreements: [] } }));
  await page.route("**/api/partner-ledger?**", (route) => route.fulfill({ json: {
    openingBalance: 0, closingBalance: 0, entries: [
      { id: "sale", entry_date: "2026-12-03", entry_type: "sale", amount: 6600, runningBalance: 6600, memo: "합성 매출 기록", source_document_id: id },
      { id: "reversal", entry_date: "2026-12-04", entry_type: "reversal", amount: -6600, runningBalance: 0, memo: "합성 취소 기록", source_document_id: id },
    ],
  } }));

  await page.goto("/operations/documents");
  await page.getByRole("button", { name: "열기", exact: true }).click();
  await page.getByRole("button", { name: "거래처원장 보기" }).click();
  const query = page.waitForRequest((request) => new URL(request.url()).pathname === "/api/partner-ledger");
  await page.getByRole("button", { name: "원장 조회" }).click();
  const params = new URL((await query).url()).searchParams;
  expect(Object.fromEntries(params)).toMatchObject({
    partnerType: "customer", partnerId: "fixture-customer", dateFrom: "2026-12-03", dateTo: "2026-12-04",
  });
  await expect(page.getByText("합성 매출 기록")).toBeVisible();
  await expect(page.getByText("합성 취소 기록")).toBeVisible();
});
