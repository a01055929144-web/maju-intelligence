import { expect, test } from "@playwright/test";
import { storeTab } from "./store-tab";

for (const width of [390, 1440]) test(`재주문할 수 있는 품목이 0개면 기존 수량과 요청사항을 지킨다 ${width}`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  const day = "2099-01-05";
  const product = { key: "available:", productId: "available", promotionId: null, name: "합성 식품", category: "합성",
    brand: "", spec: "", unit: "묶음", badge: "", taxType: "exempt", unitPrice: 1000, priceIncludesTax: false, isMarketPrice: false,
    remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null };
  const previous = (id: string) => ({ product_id: id, promotion_id: null, product_name: "합성 " + id, quantity: 1, unit_price: 1000, total_amount: 1000 });
  let loads = 0;
  await page.route("**/api/storefront", route => {
    loads++;
    return route.fulfill({ json: {
      store: { title: "합성 주문", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "합성 배송지", version: 1,
        validUntil: "2099-12-31", priceAvailable: true, canOrder: true, nextDeliveryDate: day, selectedDeliveryDate: day,
        notice: "", marketPriceNotice: "", lines: [product],
        policy: { weekdays: [0,1,2,3,4,5,6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "22:00", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 } },
      orders: [{ id: "synthetic-previous", deliveryDate: day, status: "delivered", knownTotal: 1000, requestMemo: "", marketPricePending: false,
        submittedAt: "2099-01-01T00:00:00Z", revision: 1, lines: [previous("removed")] }],
      preferences: [], historyPage: 1, historyHasMore: false,
    } });
  });
  await page.goto("/store#synthetic-empty-reorder");
  await storeTab(page, "주문").click();
  if (width === 1440) await page.getByRole("button", { name: "격자형" }).click();
  const quantity = page.getByLabel("합성 식품 수량", { exact: true });
  await quantity.fill("3");
  await quantity.blur();
  const memo = page.getByRole("textbox", { name: /배송 요청사항/ });
  await memo.fill("합성 요청");
  await storeTab(page, "내역").click();
  const before = loads;
  await page.getByRole("button", { name: "다시 담기", exact: true }).click();
  const status = page.getByRole("status").filter({ hasText: "지금 다시 담을 수 있는 품목이 없습니다." });
  await expect(status).toBeVisible();
  await expect(page.getByRole("button", { name: "다시 담기", exact: true })).toBeVisible();
  await info.attach(`empty-reorder-${width}`, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
  expect(await status.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(12);
  await storeTab(page, "주문").click();
  await expect(quantity).toHaveValue("3");
  await expect(memo).toHaveValue("합성 요청");
  expect(loads).toBe(before);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
