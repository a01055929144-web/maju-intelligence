import { expect, test } from "@playwright/test";

// CC29-11: 선주문 상품은 표에 "선주문 · 배송 전날 14:00 마감" 배지(작은 글씨 대신)로 보인다.
test("매장 주문 표: 선주문 배지", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route("**/api/storefront", (route) => route.fulfill({ json: {
    store: {
      title: "합성 주문", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "서울 마포구 합성로 1 2층",
      version: 1, validUntil: "2099-12-31", priceAvailable: true, canOrder: true, nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05",
      deliveryGuide: "오늘 주문하면 내일 배송", deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] },
      notice: "", marketPriceNotice: "", policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "23:59", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 },
      lines: [{ key: "product:", productId: "60000000-0000-4000-8000-000000000001", promotionId: null, name: "합성 선주문 상품", category: "농산", brand: "", spec: "10kg", unit: "망", badge: "", taxType: "exempt", unitPrice: 12000, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null,
        productCutoff: { cutoffAtKst: "2098-12-31T14:00:00+09:00", daysBefore: 1, time: "14:00" } }],
    },
    orders: [], preferences: [], historyPage: 1, historyHasMore: false,
  } }));
  await page.goto("/store?view=order#synthetic-preorder");
  const row = page.getByRole("row").filter({ hasText: "합성 선주문 상품" });
  await expect(row.getByText("선주문 · 배송 전날 14:00 마감")).toBeVisible();
});
