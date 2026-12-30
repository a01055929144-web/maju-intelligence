import { expect, test } from "@playwright/test";
import { storeTab } from "./store-tab";

// 긴급 P1(11/30 16:34): received=1 링크에서 받은 단가표가 그 배송일에 0건이면 품목 0개로 막혔다.
// → 토글은 항상 보이고, 0건이면 자동으로 전체 상품 + 안내, 주문 가능.
const store = {
  source: "catalog", title: "전체 상품", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "합성 주소", version: 0,
  validUntil: "2099-12-31", priceAvailable: true, canOrder: true, deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] },
  nextDeliveryDate: "2099-01-06", selectedDeliveryDate: "2099-01-06", notice: "", marketPriceNotice: "",
  policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 1, cutoffTime: "22:00", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 }, lines: [],
};
const line = (id: string, name: string) => ({ productId: id, name, category: "합성분류", brand: "", spec: "1kg", unit: "개", isMarket: false, taxType: "exempt", price: 2000, todayBasePrice: null, lastDispatch: null });

for (const width of [1440,1024,390]) test(`받은 단가표가 배송일에 0건이면 전체 상품으로 보여 주고 주문할 수 있다 (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const calls: Array<{ received?: boolean }> = [];
  let placed: { lines: Array<{ productId: string; quantity: number }> } | null = null;
  await page.route("**/api/storefront/catalog", async (route) => {
    const body = route.request().postDataJSON() as { received?: boolean };
    calls.push({ received: body.received });
    return route.fulfill({ json: { lines: body.received ? [] : [line("p1", "합성 양파")], page: 1, hasMore: false, marketPriceNotice: "" } });
  });
  await page.route("**/api/storefront", async (route) => {
    if (route.request().method() === "PUT") { placed = route.request().postDataJSON(); return route.fulfill({ json: { result: { id: "o1", revision: 1 } } }); }
    return route.fulfill({ json: { store, orders: [], preferences: [], historyPage: 1, historyHasMore: false } });
  });
  await page.goto("/store?received=1#synthetic-catalog-token");
  await storeTab(page, "주문").click();
  await expect(page.getByTestId("received-empty-notice")).toContainText("받은 단가표가 1/6에는 없습니다");
  await page.screenshot({path:'r25-proof/2787-'+width+'-before.png',animations:'disabled',fullPage:true});
  await expect(page.getByText("합성 양파", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "전체 상품", exact: true })).toBeVisible();   // 안내의 버튼 이름 = 실제 버튼
  await expect(page.getByRole("button", { name: "받은 단가표", exact: true })).toBeVisible();
  expect(calls.some((call) => call.received === true)).toBe(true);
  expect(calls.at(-1)?.received).toBeUndefined();
  if (width >= 1024) await page.getByRole("button", { name: "격자형", exact: true }).click();
  await page.getByRole("button", { name: "합성 양파 수량 늘리기" }).click();
  await page.getByRole("button", { name: "후결제로 주문 신청" }).click();
  await expect(page.getByText("주문을 받았습니다")).toBeVisible();
  await page.screenshot({path:'r25-proof/2787-'+width+'-after.png',animations:'disabled',fullPage:true});
  expect(placed!.lines.map((l) => [l.productId, l.quantity])).toEqual([["p1", 1]]);
});
