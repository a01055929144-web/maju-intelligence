import { expect, test } from "@playwright/test";

for (const sample of [
  { partnerType: "supplier", entryType: "payment", partner: "합성 매입처", id: "00000000-0000-4000-8000-000000000006",
    number: "PU-2026-000001", type: "purchase", total: 22000, paid: 10000, width: 1440 },
  { partnerType: "customer", entryType: "receipt", partner: "합성 매출처", id: "00000000-0000-4000-8000-000000000007",
    number: "SA-2026-000001", type: "sale", total: 6600, paid: 2000, width: 390 },
]) {
  test(`원장에서 배분 전표를 연다 (${sample.entryType}, ${sample.width}px)`, async ({ page }) => {
    await page.setViewportSize({ width: sample.width, height: 900 });
    expect((await page.request.post("/api/customer/login", {
      data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" },
    })).ok()).toBeTruthy();

    const partner = { id: "fixture-partner", name: sample.partner };
    const document = {
      id: sample.id, documentType: sample.type, documentNumber: sample.number, documentDate: "2026-12-03",
      status: "confirmed", partnerName: sample.partner, totalAmount: sample.total, taxAmount: sample.total / 11,
      createdAt: "2026-12-03T00:00:00Z", lines: [],
      ...(sample.partnerType === "supplier" ? { supplierId: partner.id } : { customerId: partner.id }),
    };
    await page.route("**/api/business-documents**", (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith("/" + sample.id)) return route.fulfill({ json: { document } });
      if (url.searchParams.get("mode") === "options") return route.fulfill({ json: {
        customers: sample.partnerType === "customer" ? [partner] : [],
        suppliers: sample.partnerType === "supplier" ? [partner] : [], products: [], supplierProducts: [],
      } });
      return route.fulfill({ json: { items: [] } });
    });
    await page.route("**/api/inventory/documents/**", (route) => route.fulfill({ json: { status: [] } }));
    await page.route("**/api/customers/**/contract-prices**", (route) => route.fulfill({ json: { agreements: [] } }));
    await page.route("**/api/partner-ledger?**", (route) => route.fulfill({ json: {
      openingBalance: 0, closingBalance: sample.total - sample.paid - 1, entries: [
        { id: "document-entry", entry_date: "2026-12-03", entry_type: sample.type, amount: sample.total,
          runningBalance: sample.total, source_document_id: sample.id },
        { id: "allocated-entry", entry_date: "2026-12-03", entry_type: sample.entryType, amount: -sample.paid,
          runningBalance: sample.total - sample.paid, source_document_id: null,
          payment_allocations: [{ document_id: sample.id, allocated_amount: sample.paid }], memo: "합성 배분" },
        { id: "unlinked-entry", entry_date: "2026-12-03", entry_type: sample.entryType, amount: -1,
          runningBalance: sample.total - sample.paid - 1, source_document_id: null, payment_allocations: [], memo: "합성 미배분" },
      ],
    } }));

    await page.goto("/operations/documents");
    await page.getByRole("button", { name: "거래처원장", exact: true }).click();
    await page.getByLabel("원장 거래처 구분").selectOption(sample.partnerType);
    await page.getByLabel("원장 거래처", { exact: true }).selectOption(partner.id);
    await page.getByRole("button", { name: "원장 조회", exact: true }).click();
    const allocated = page.getByRole("row").filter({ hasText: "합성 배분" });
    const unlinked = page.getByRole("row").filter({ hasText: "합성 미배분" });
    await expect(unlinked.getByRole("button")).toHaveCount(0);
    await expect(allocated.getByText(`배분 ${sample.paid.toLocaleString("ko-KR")}원`, { exact: true })).toBeVisible();
    await allocated.getByRole("button", { name: "배분 전표 열기", exact: true }).click();
    await expect(page.getByRole("heading", { name: sample.number, exact: true })).toBeVisible();
  });
}
