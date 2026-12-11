import { expect, test } from "@playwright/test";

for (const width of [1440, 390]) {
  test(`거래처 전표 링크가 목록과 새 전표를 미리 선택한다 (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
    const partnerId = "10000000-0000-4000-8000-000000000002";
    const listPartnerIds: string[] = [];
    await page.route(/\/api\/business-documents(?:\?|$)/, (route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.get("mode") === "options") return route.fulfill({ json: { customers: [{ id: partnerId, name: "합성거래처 02" }], suppliers: [], products: [], supplierProducts: [] } });
      listPartnerIds.push(url.searchParams.get("partnerId") || "");
      return route.fulfill({ json: { items: [] } });
    });

    await page.goto(`/operations/documents?partnerType=customer&partnerId=${partnerId}`);

    await expect(page).toHaveURL(/\/operations\/documents\?partnerType=customer/);
    await expect(page.getByLabel("거래처 필터")).toHaveValue(partnerId);
    await expect(page.getByLabel("매출처")).toHaveValue(partnerId);
    await expect.poll(() => listPartnerIds).toContain(partnerId);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}

for (const width of [1440, 390]) {
  test(`전표 조회 조건을 화면 너비에 맞게 배치한다 (${width}px)`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
    await page.route(/\/api\/business-documents(?:\?|$)/, (route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.get("mode") === "options") return route.fulfill({ json: { customers: [{ id: "partner", name: "합성거래처" }], suppliers: [], products: [], supplierProducts: [] } });
      return route.fulfill({ json: { items: [] } });
    });
    await page.goto("/operations/documents");
    if (width === 390) {
      await page.getByRole("button", { name: "조회 조건", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "조회 조건" });
      await dialog.getByLabel("전표 상태").selectOption("draft");
      await page.screenshot({ path: testInfo.outputPath("business-document-filters-390.png"), fullPage: false });
      await dialog.getByRole("button", { name: "결과 보기" }).click();
      await expect(page.getByRole("button", { name: "조회 조건 1", exact: true })).toBeVisible();
    } else {
      await expect(page.getByLabel("전표 상태")).toBeVisible();
      await expect(page.getByRole("button", { name: /조회 조건/ })).toBeHidden();
    }
    await page.screenshot({ path: testInfo.outputPath(`business-document-filter-${width}.png`), fullPage: false });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}

for (const sample of [
  { type: "purchase", partnerType: "supplier", partnerName: "합성 매입처", documentNumber: "PU-2026-000001", amount: 22000, width: 1440 },
  { type: "sale", partnerType: "customer", partnerName: "합성 매출처", documentNumber: "SA-2026-000001", amount: 6600, width: 390 },
]) {
  test(`확정 전표에서 같은 거래처와 거래일 원장을 연다 (${sample.type}, ${sample.width}px)`, async ({ page }) => {
    await page.setViewportSize({ width: sample.width, height: 900 });
    expect((await page.request.post("/api/customer/login", {
      data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" },
    })).ok()).toBeTruthy();
    const partnerId = "10000000-0000-4000-8000-000000000002";
    const documentId = sample.type === "purchase"
      ? "00000000-0000-0000-0000-000000000006" : "00000000-0000-0000-0000-000000000007";
    const date = "2026-12-03";
    const partner = { id: partnerId, name: sample.partnerName };
    const document = {
      id: documentId, documentType: sample.type, documentNumber: sample.documentNumber, documentDate: date,
      status: "confirmed", partnerName: partner.name, totalAmount: sample.amount, taxAmount: sample.amount / 11,
      createdAt: `${date}T00:00:00Z`, lines: [],
      ...(sample.partnerType === "customer" ? { customerId: partnerId } : { supplierId: partnerId }),
    };
    await page.route("**/api/business-documents**", (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith("/" + documentId)) return route.fulfill({ json: { document } });
      if (url.searchParams.get("mode") === "options") return route.fulfill({ json: {
        customers: [], suppliers: [], products: [], supplierProducts: [],
      } });
      return route.fulfill({ json: { items: [document] } });
    });
    await page.route("**/api/inventory/documents/**", (route) => route.fulfill({ json: { status: [] } }));
    await page.route("**/api/partner-ledger?**", (route) => route.fulfill({ json: {
      openingBalance: 0, closingBalance: sample.amount, entries: [{
        id: "ledger-entry", source_document_id: documentId, entry_date: date, entry_type: sample.type,
        memo: sample.documentNumber, amount: sample.amount, runningBalance: sample.amount,
      }],
    } }));

    await page.goto("/operations/documents");
    await page.getByRole("button", { name: "열기", exact: true }).click();
    await page.getByRole("button", { name: "거래처원장 보기", exact: true }).click();
    await expect(page.getByLabel("원장 거래처 구분")).toHaveValue(sample.partnerType);
    const ledgerPartner = page.getByLabel("원장 거래처", { exact: true });
    await expect(ledgerPartner).toHaveValue(partnerId);
    await expect(ledgerPartner.locator("option:checked")).toHaveText(sample.partnerName);
    await expect(page.getByLabel("원장 시작일")).toHaveValue(date);
    await expect(page.getByLabel("원장 종료일")).toHaveValue(date);

    const lookup = page.waitForRequest((request) => new URL(request.url()).pathname === "/api/partner-ledger");
    await page.getByRole("button", { name: "원장 조회", exact: true }).click();
    const query = new URL((await lookup).url()).searchParams;
    expect(Object.fromEntries(query)).toMatchObject({ partnerId, partnerType: sample.partnerType, dateFrom: date, dateTo: date });
    await expect(page.getByText(sample.documentNumber, { exact: true })).toBeVisible();
    await expect(page.getByText(new Intl.NumberFormat("ko-KR").format(sample.amount) + "원", { exact: true }).first()).toBeVisible();
  });
}
