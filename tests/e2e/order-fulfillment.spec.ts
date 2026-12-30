import { expect, test } from "@playwright/test";

const companyId = "00000000-0000-4000-8000-000000000001";
const items = [
  { orderId: "00000000-0000-4000-8000-000000000101", customerName: "합성 동부 식당", deliveryDate: "2026-11-18", territory: "동부", vehicle: "1호차", requestMemo: "파손 주의 · [급함] 작은 양파", productId: "p1", productName: "양파", specification: "15kg", unit: "망", quantity: 3, marketPrice: false, trackingEnabled: true, supplierNames: [], mode: "inventory", source: "app", supplier: "매입처 미등록" },
  { orderId: "00000000-0000-4000-8000-000000000101", customerName: "합성 동부 식당", deliveryDate: "2026-11-18", territory: "동부", vehicle: "1호차", requestMemo: "", productId: "p2", productName: "감자", specification: "10kg", unit: "박스", quantity: 1, marketPrice: false, trackingEnabled: true, supplierNames: [], mode: "inventory", source: "app", supplier: "매입처 미등록" },
  { orderId: "excel:b1:r1", customerName: "합성 서부 식당", deliveryDate: "2026-11-18", territory: "서부", vehicle: "2호차", requestMemo: "", productId: "p1", productName: "양파", specification: "1kg", unit: "봉", quantity: 5, marketPrice: false, trackingEnabled: false, supplierNames: [], mode: "purchase", source: "excel", supplier: "매입처 미등록" },
  { orderId: "excel:b1:r2", customerName: "합성 남부 식당", deliveryDate: "2026-11-18", territory: "서부", vehicle: "2호차", requestMemo: "", productId: "p1", productName: "양파", specification: "1kg", unit: "봉", quantity: 2, marketPrice: false, trackingEnabled: false, supplierNames: [], mode: "purchase", source: "excel", supplier: "매입처 미등록" },
];

for (const width of [1440, 390]) test(`CX-66 dispatch button handles API failure and success without overflow at ${width}px`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: width === 390 ? 900 : 1000 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  let postCount = 0;
  let dispatched = false;
  await page.route("**/api/orders/fulfillment*", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { items: dispatched ? [] : items, overview: { deliveryDate: "2026-12-01", confirmedCount: 1, needsConfirmationCount: 2 } } });
    postCount += 1;
    const body = route.request().postDataJSON() as { companyId: string; orderIds: string[]; idempotencyKey: string };
    expect(body.companyId).toBe(companyId);
    expect(body.orderIds).toEqual([items[0].orderId]);
    expect(body.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    if (postCount === 1) return route.fulfill({ status: 409, json: { message: "합성 재고 부족으로 출고하지 못했습니다." } });
    dispatched = true;
    return route.fulfill({ json: { orders: body.orderIds.map((orderId) => ({ orderId, status: "in_delivery" })) } });
  });

  await page.goto(`/orders/fulfillment?companyId=${companyId}`);
  await expect(page.getByRole("heading", { name: "출고 준비" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "배송일", exact: true })).toHaveValue("2026-12-01");
  await expect(page.getByText("확인된 주문 1건", { exact: true })).toBeVisible();
  await expect(page.getByText("확인 필요 2건", { exact: true })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "양파 15kg" })).toContainText("합성 동부 식당: 파손 주의 · [급함] 작은 양파");
  await expect(page.getByRole("link", { name: "주문 관리에서 확인" })).toHaveAttribute("href", `/orders?companyId=${companyId}`);
  await expect(page.getByRole("link", { name: "주문 관리로", exact: true })).toHaveAttribute("href", `/orders?companyId=${companyId}`);
  await expect(page.getByText("양파 15kg", { exact: true })).toBeVisible();
  await expect(page.getByText("양파 1kg", { exact: true })).toBeVisible();
  await expect(page.getByText("앱 주문 2줄 · 이카운트 엑셀 2줄", { exact: false })).toBeVisible();
  await expect(page.getByText("앱 주문", { exact: true })).toHaveCount(2);
  await expect(page.getByText("이카운트 엑셀", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath(`CX-66-sources-${width}.png`), fullPage: true });

  await page.getByRole("tab", { name: "피킹표", exact: true }).click();
  const printPaper = page.getByTestId("fulfillment-print-paper");
  await expect(printPaper).toContainText("앱 주문");
  await expect(printPaper).toContainText("이카운트 엑셀");
  expect(await page.locator("style[data-fulfillment-print]").textContent()).toContain("size:A4 portrait");
  await printPaper.screenshot({ path: testInfo.outputPath(`CX-66-picking-print-${width}.png`) });
  await page.getByRole("tab", { name: "상차표", exact: true }).click();
  await expect(printPaper).toContainText("양파 15kg 3망");
  await expect(printPaper).toContainText("감자 10kg 1박스");
  await expect(printPaper).toContainText("양파 1kg 5봉");
  await expect(printPaper).toContainText("파손 주의 · [급함] 작은 양파");
  const eastRows = printPaper.locator("tbody tr").filter({ hasText: "합성 동부 식당" });
  await expect(eastRows).toHaveCount(2);
  await expect(eastRows.nth(0).locator("td").nth(3)).toHaveText("1");
  await expect(eastRows.nth(1).locator("td").nth(3)).toHaveText("1");
  await expect(printPaper.locator("tbody tr").filter({ hasText: "합성 남부 식당" }).locator("td").nth(3)).toHaveText("1");
  await expect(printPaper.locator("tbody tr").filter({ hasText: "합성 서부 식당" }).locator("td").nth(3)).toHaveText("2");
  await page.getByRole("tab", { name: "매입처 발주서", exact: true }).click();
  await expect(printPaper.locator("tbody tr")).toHaveCount(1);
  await expect(printPaper.locator("tbody tr")).toContainText("7");
  await page.getByRole("tab", { name: "선주문 집계", exact: true }).click();

  const dispatch = page.getByRole("button", { name: "출고 확정", exact: true });
  await expect(dispatch).toBeEnabled();
  const confirmDispatch = () => page.getByRole("dialog", { name: "확인" }).getByRole("button", { name: "이 주문 출고 확정", exact: true }).click();
  await dispatch.click(); await confirmDispatch();
  await expect(page.getByRole("alert").filter({ hasText: "합성 재고 부족" })).toBeVisible();
  await dispatch.click(); await confirmDispatch();
  await expect(page.getByText("확인된 주문이 없습니다.", { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("1건 출고를 확정했습니다.");
  await expect(page.getByText("선택한 배송일에 출고할 확인 완료 주문이 없습니다.", { exact: false })).toBeVisible();
  await expect(page.getByRole("link", { name: "주문 관리로", exact: true })).toHaveCount(2);
  expect(postCount).toBe(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath(`CX-66-dispatch-${width}.png`), fullPage: true });
});

for (const width of [390, 1440]) test(`OPS-32 배송일별 선주문 집계가 주문 품목 합계와 일치한다 ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const first = "2026-12-01", second = "2026-12-02";
  const lines = [
    { ...items[0], deliveryDate: first, requestMemo: "", quantity: 3 },
    { ...items[1], deliveryDate: first, quantity: 1 },
    { ...items[0], deliveryDate: first, requestMemo: "", orderId: crypto.randomUUID(), customerName: "합성 둘", quantity: 4 },
    { ...items[0], deliveryDate: second, requestMemo: "", orderId: crypto.randomUUID(), quantity: 9 },
  ];
  const methods: string[] = [];
  await page.route("**/api/orders/fulfillment*", route => {
    const request = route.request();
    methods.push(request.method());
    const query = new URL(request.url()).searchParams;
    if (request.method() !== "GET" || query.get("companyId") !== companyId) return route.abort();
    const deliveryDate = query.get("deliveryDate") || first;
    const selected = lines.filter(line => line.deliveryDate === deliveryDate);
    return route.fulfill({ json: { items: selected, overview: {
      deliveryDate, confirmedCount: new Set(selected.map(line => line.orderId)).size, needsConfirmationCount: 0,
      afterCutoffCount: deliveryDate === first ? 1 : 0,
    } } });
  });

  await page.goto(`/orders/fulfillment?companyId=${companyId}`);
  await expect(page.getByRole("heading", { name: "출고 준비" })).toBeVisible();
  await page.getByRole("tab", { name: "선주문 집계", exact: true }).click();
  const date = page.getByRole("textbox", { name: "배송일", exact: true });
  const onion = page.getByRole("row").filter({ hasText: "양파 15kg" });
  const potato = page.getByRole("row").filter({ hasText: "감자 10kg" });
  for (const day of [first, second, first]) {
    await date.fill(day);
    await expect(page.getByText(day === first ? "확인된 주문 2건" : "확인된 주문 1건", { exact: true })).toBeVisible();
    await expect(page.getByText("오늘 마감 이후 새 주문 1건", { exact: true })).toHaveCount(day === first ? 1 : 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(onion.getByRole("cell", { name: day === first ? "7 망" : "9 망", exact: true })).toBeVisible();
    if (day === first) await expect(potato.getByRole("cell", { name: "1 박스", exact: true })).toBeVisible();
    else await expect(potato).toHaveCount(0);
  }
  expect([...new Set(methods)]).toEqual(["GET"]);
});
