import { expect, test } from "@playwright/test";

const companyId = "00000000-0000-4000-8000-000000000001";
const orderId = "00000000-0000-4000-8000-000000000604";
const deliveryDate = "2026-12-16";
const customerName = "합성 S6 연속 매장";

const exportOrder = (id: string, name: string) => ({
  id, customerName: name, deliveryAddress: "서울 합성구 전체로 1", orderedBy: "합성 점주 · 점주",
  deliveryDate, status: "received", knownTotal: 11000, hasMarketPrice: false, supplyAmount: 10000, taxAmount: 1000,
  loadingPosition: "정문", recipientPhoneLast4: "0604", deliveryPasswordSet: true, requestMemo: "전체 내려받기",
  submittedAt: "2026-12-14T00:10:00Z", updatedAt: "2026-12-14T00:20:00Z", revision: 2,
  lines: [{ id: `${id}-line`, name: `${name} 품목`, spec: "1kg", unit: "봉", quantity: 1, unitPrice: 10000,
    supply: 10000, tax: 1000, total: 11000, marketPrice: false, promotion: false }],
});

test("S6-04 full-filter workbook gathers every server page and keeps both sheets synchronized", async ({ page }) => {
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const first = exportOrder("00000000-0000-4000-8000-000000000611", "합성 S6 첫 페이지");
  const second = exportOrder("00000000-0000-4000-8000-000000000612", "합성 S6 다음 페이지");
  const requestedPages: string[] = [];
  await page.route("**/api/customer/order-quantity-controls", route => route.fulfill({ json: { enabled: false } }));
  await page.route("**/api/customer/order-notification-count*", route => route.fulfill({ json: { count: 0, orders: [], liveUpdates: false } }));
  await page.route("**/api/customer/store-notifications", route => route.fulfill({ json: { items: [] } }));
  await page.route(/\/api\/orders(?:\?.*)?$/, route => {
    const requestedPage = new URL(route.request().url()).searchParams.get("page") || "1";
    requestedPages.push(requestedPage);
    return route.fulfill({ json: requestedPage === "1"
      ? { items: [first], statusCounts: { received: 2 }, hasMore: true }
      : { items: [second], statusCounts: { received: 2 }, hasMore: false } });
  });
  await page.goto(`/orders?companyId=${companyId}`);
  await expect(page.getByRole("button", { name: first.customerName, exact: true })).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "엑셀 내려받기", exact: true }).click()]);
  const XLSX = await import("xlsx");
  const book = XLSX.read(await (await import("node:fs/promises")).readFile((await download.path())!));
  const summary = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets["주문 요약"]);
  const detail = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets["품목 상세"]);
  expect(summary.map(row => row["주문번호"])).toEqual([first.id, second.id]);
  expect(detail.map(row => row["주문번호"])).toEqual([first.id, second.id]);
  expect(requestedPages).toEqual(["1", "1", "2"]);
  await expect(page.getByRole("status").filter({ hasText: "2건·2품목을 내려받았습니다." })).toBeVisible();
});

for (const width of [1440, 390]) test(`S6-04 keeps one order through notification, workbook, A4 print and dispatch at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => {
    window.print = () => { document.documentElement.dataset.s6PrintCalls = String(Number(document.documentElement.dataset.s6PrintCalls || "0") + 1); };
  });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();

  const order = {
    id: orderId, customerName, deliveryAddress: "서울 합성구 연속로 6", orderedBy: "합성 점주 · 점주",
    deliveryDate, status: "received", knownTotal: 33000, hasMarketPrice: false,
    supplyAmount: 30000, taxAmount: 3000, loadingPosition: "후문 냉장고", recipientPhoneLast4: "0604", deliveryPasswordSet: true,
    requestMemo: "S6 한 주문 연속 확인", submittedAt: "2026-12-14T00:10:00Z", updatedAt: "2026-12-14T00:20:00Z", revision: 2,
    lines: [{ id: "s6-line-1", name: "합성 S6 감자", spec: "10kg", unit: "박스", quantity: 3, unitPrice: 10000,
      supply: 30000, tax: 3000, total: 33000, marketPrice: false, promotion: false, memo: "파손 주의" }],
  };
  let notificationReads = 0;
  const dispatches: Array<{ companyId: string; orderIds: string[]; idempotencyKey: string }> = [];
  await page.route("**/api/customer/order-quantity-controls", route => route.fulfill({ json: { enabled: false } }));
  await page.route("**/api/customer/order-notification-count*", route => {
    notificationReads += 1;
    return route.fulfill({ json: { count: 1, orders: [{ id: orderId, revision: 2 }], liveUpdates: false, historyV2: true } });
  });
  await page.route("**/api/customer/store-notifications", route => route.fulfill({ json: { items: [] } }));
  await page.route(/\/api\/orders(?:\?.*)?$/, route => route.fulfill({ json: {
    items: [order], statusCounts: { submitted: 0, received: 1, in_delivery: 0 }, hasMore: false,
  } }));
  await page.route(/\/api\/orders\/fulfillment(?:\?.*)?$/, route => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON() as { companyId: string; orderIds: string[]; idempotencyKey: string };
      dispatches.push(body);
      expect(body).toMatchObject({ companyId, orderIds: [orderId] });
      expect(body.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
      return route.fulfill({ json: { orders: [{ orderId, status: "in_delivery" }] } });
    }
    const url = new URL(route.request().url());
    expect(url.searchParams.get("companyId")).toBe(companyId);
    expect(url.searchParams.get("deliveryDate")).toBe(deliveryDate);
    return route.fulfill({ json: {
      items: dispatches.length ? [] : [{ orderId, customerName, deliveryDate, territory: "합성 동부", vehicle: "1호차", requestMemo: "파손 주의",
        productId: "s6-product-1", productName: "합성 S6 감자", specification: "10kg", unit: "박스", quantity: 3,
        marketPrice: false, trackingEnabled: true, supplierNames: [], mode: "inventory", source: "app", supplier: "매입처 미등록" }],
      overview: { deliveryDate, confirmedCount: 1, needsConfirmationCount: 0 },
    } });
  });

  await page.goto(`/orders?companyId=${companyId}`);
  await expect(page.getByRole("button", { name: customerName, exact: true })).toBeVisible();
  expect(notificationReads).toBeGreaterThan(0);
  await page.getByRole("button", { name: customerName, exact: true }).click();
  const detail = page.getByRole(width === 390 ? "dialog" : "region", { name: `${customerName} 주문 상세`, exact: true });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    detail.getByRole("button", { name: "이 주문 엑셀", exact: true }).click(),
  ]);
  const XLSX = await import("xlsx");
  const book = XLSX.read(await (await import("node:fs/promises")).readFile((await download.path())!));
  expect(book.SheetNames).toEqual(["주문 요약", "품목 상세"]);
  const summary = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets["주문 요약"]);
  const lines = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets["품목 상세"]);
  expect(summary).toEqual([expect.objectContaining({ 주문번호: orderId, 매장: customerName, 배송일: deliveryDate })]);
  expect(lines).toEqual([expect.objectContaining({ 주문번호: orderId, 매장: customerName, 배송일: deliveryDate, 품목: "합성 S6 감자", 수량: 3 })]);

  await detail.getByTestId("next-action").getByRole("link", { name: "출고 준비로" }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/fulfillment\\?companyId=${companyId}&deliveryDate=${deliveryDate}$`));
  const loadingTab = page.getByRole("tab", { name: "상차표", exact: true });
  await loadingTab.click();
  await expect(loadingTab).toHaveAttribute("aria-selected", "true");
  const paper = page.getByTestId("fulfillment-print-paper");
  await expect(paper).toContainText(customerName);
  await expect(paper).toContainText("합성 S6 감자 10kg 3박스");
  await expect(paper).toContainText("파손 주의");
  expect(await page.locator("style[data-fulfillment-print]").textContent()).toContain("size:A4 portrait");
  await page.getByRole("button", { name: "PDF·인쇄", exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.s6PrintCalls)).toBe("1");
  await page.getByRole("button", { name: "출고 확정", exact: true }).click();
  await page.getByRole("dialog", { name: "확인" }).getByRole("button", { name: "이 주문 출고 확정", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("1건 출고를 확정했습니다.");
  expect(dispatches).toHaveLength(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 3)).toBe(true);
});

test("S6-04 does not report success for an incomplete 2xx dispatch response", async ({ page }) => {
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  let posts = 0;
  const malformed = [null, {}, { orders: {} }, { orders: [null] }];
  await page.route(/\/api\/orders\/fulfillment(?:\?.*)?$/, route => {
    if (route.request().method() === "POST") { posts += 1; return route.fulfill({ json: malformed[posts - 1] }); }
    return route.fulfill({ json: {
      items: [{ orderId, customerName, deliveryDate, territory: "합성 동부", vehicle: "1호차", requestMemo: "",
        productId: "s6-product-1", productName: "합성 S6 감자", specification: "10kg", unit: "박스", quantity: 3,
        marketPrice: false, trackingEnabled: true, supplierNames: [], mode: "inventory", source: "app", supplier: "매입처 미등록" }],
      overview: { deliveryDate, confirmedCount: 1, needsConfirmationCount: 0 },
    } });
  });
  await page.goto(`/orders/fulfillment?companyId=${companyId}&deliveryDate=${deliveryDate}`);
  for (const attempt of malformed) {
    await page.getByRole("button", { name: "출고 확정", exact: true }).click();
    await page.getByRole("dialog", { name: "확인" }).getByRole("button", { name: "이 주문 출고 확정", exact: true }).click();
    await expect(page.getByText("출고 결과를 확인하지 못했습니다. 새로고침해 주문 상태를 확인해 주세요.", { exact: true })).toBeVisible();
    await expect(page.getByText("1건 출고를 확정했습니다.", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "출고 확정", exact: true })).toBeDisabled();
    if (attempt !== malformed.at(-1)) await page.getByRole("button", { name: "새로고침", exact: true }).click();
  }
  expect(posts).toBe(malformed.length);
});
