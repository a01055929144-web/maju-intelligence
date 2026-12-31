import { expect, test } from "@playwright/test";
import { publishFirstSheet, receiveFirstOrder } from "./ops-05-steps";
import { uploadThreeMonths } from "./purchase-three-months-steps";

for (const width of [390, 1440]) test(`ERP-26 동일 마스터 3개월 매입부터 첫 주문 출고까지 ${width}`, async ({ page, baseURL, browser }, info) => {
  if (!baseURL || new URL(baseURL).hostname !== "127.0.0.1") throw Error("CI local only");
  page.setDefaultNavigationTimeout(110_000);
  page.setDefaultTimeout(45_000);
  const master = await test.step("등록된 합성 마스터의 매입 이력과 최신가", () => uploadThreeMonths(page, width));
  test.setTimeout(540_000);
  expect(master).toMatchObject({ code: "ERP-1", cost: 124.13, priceDate: "2026-12-01" });
  const id = master.id;
  let price = 0;
  const writes: unknown[] = [];
  const reads: number[] = [];
  await page.route("**/api/dashboard/first-order?*", route => {

    return route.fulfill({ json: { product: true, customer: true, territory: true, sheet: false, link: false, order: false, unpricedCount: price === 0 ? 1 : 0 } });
  });
  await page.route("**/api/price-sheets/folder-order?*", route => route.fulfill({ json: { folders: [] } }));
  await page.route("**/api/price-sheets?*", route => {
    if (route.request().method() === "GET") reads.push(price);
    if (route.request().method() === "POST") {
      const command = route.request().postDataJSON();
      writes.push(command);
      if (command.action === "direct" && command.productId === id) price = command.price;
    }
    const item = { id, name: master.name, active: true, category: "합성", cost: master.cost, price, directPrice: price || null, groupId: null, itemMargin: null, appliedCost: master.cost, appliedMargin: 0, appliedRounding: 10 };
    return route.fulfill({ json: { items: [item], groups: [], categories: [], defaultMargin: 10, defaultRounding: 10, pendingCount: 0, total: 1, page: 1, pageSize: 50, lastBatch: null, restored: false } });
  });
  await page.goto("/dashboard?tab=today", { waitUntil: "domcontentloaded" });
  await page.getByRole("link", { name: "판매가 정하기" }).click();
  await expect(page).toHaveURL(/\/revenue\/pricing\/catalog\?view=prices$/, { timeout: 60_000 });
  await page.getByRole("button", { name: /판매가 0 상품만/ }).click();
  const input = page.getByLabel(`${master.name} 판매가`, { exact: true });
  await input.fill("140");
  await input.blur();
  await page.getByRole("dialog").getByRole("button", { name: "고정", exact: true }).click();
  await expect.poll(() => writes).toEqual([{ action: "direct", productId: id, price: 140 }]);
  await page.goto("/revenue/pricing/catalog?view=prices", { waitUntil: "domcontentloaded" });
  await expect(input).toHaveValue("140");
  expect(reads.at(-1)).toBe(140);
  await page.unroute("**/api/price-sheets?*");
  const { product, published } = await publishFirstSheet(page, width, {
    id, name: master.name, displayName: master.name, active: true, brand: "",
    spec: master.spec, unit: master.unit, price, taxType: "exempt",
  });
  const { store, orderId, customerName, day, line, login } = await receiveFirstOrder(page, browser, baseURL, info, { product, published });
  const productId = product.id;
  let dispatches = 0;
  const shipment = {
    orderId, customerName, deliveryDate: day, territory: "동부", vehicle: "1호차", requestMemo: "",
    productId, productName: product.name, specification: product.spec, unit: product.unit,
    quantity: line.quantity, marketPrice: false, trackingEnabled: true, supplierNames: [],
    mode: "inventory", source: "app", supplier: "매입처 미등록",
  };
  await page.route("**/api/orders/fulfillment*", async route => {
    const request = route.request();
    if (request.method() === "GET") {
      return route.fulfill({ json: { items: dispatches ? [] : [shipment], overview: {
        deliveryDate: day, confirmedCount: dispatches ? 0 : 1, needsConfirmationCount: 0,
      } } });
    }
    expect(request.method()).toBe("POST");
    expect(request.postDataJSON()).toMatchObject({ companyId: login.companyId, orderIds: [orderId] });
    expect(request.postDataJSON().idempotencyKey).toBeTruthy();
    dispatches++;
    return route.fulfill({ json: { orders: [{ orderId, status: "in_delivery" }] } });
  });
  await page.goto(`/orders/fulfillment?companyId=${login.companyId}`);
  await page.getByRole("tab", { name: "상차표", exact: true }).click();
  const stop = page.getByTestId("fulfillment-print-paper").locator("tbody tr").filter({ hasText: customerName });
  await expect(stop).toHaveCount(1);
  await expect(stop).toContainText(`${product.name} ${product.spec} ${line.quantity}${product.unit}`);
  await page.getByRole("button", { name: "출고 확정", exact: true }).click();
  await page.getByRole("dialog", { name: "확인" }).getByRole("button", { name: "이 주문 출고 확정", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("1건 출고를 확정했습니다.");
  expect(dispatches).toBe(1);
  await store.context().close();
});
