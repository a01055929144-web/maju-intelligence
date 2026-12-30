import { expect, test } from "@playwright/test";
import { storeTab } from "./store-tab";

// U1(관제탑 11/30): 상품 목록·장바구니 가격은 "오늘"이 아니라 선택한 배송일 기준이어야 한다.
// 행사(6,500원)는 2099-01-05까지, 배송일 2099-01-06 주문은 정가 7,150원으로 접수된다 → 화면도 7,150원.
const store = {
  source: "catalog", title: "전체 상품", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "합성 주소", version: 0,
  validUntil: "2099-12-31", priceAvailable: true, canOrder: true, deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] },
  nextDeliveryDate: "2099-01-06", selectedDeliveryDate: "2099-01-06", notice: "", marketPriceNotice: "",
  policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 1, cutoffTime: "22:00", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 }, lines: [],
};
const egg = (price: number, promo: boolean) => ({ productId: "egg", name: "합성 왕란", category: "합성분류", brand: "", spec: "30구", unit: "판", isMarket: false, taxType: "exempt", price,
  todayBasePrice: null, lastDispatch: null, ...(promo ? { badge: "행사", endsOn: "2099-01-05" } : {}) });

for (const width of [1440,1024,390]) test(`상품 목록·장바구니 가격은 선택한 배송일 기준 (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const calls: Array<{ deliveryDate?: string; productIds?: string[] }> = [];
  await page.route("**/api/storefront/catalog", async (route) => {
    const body = route.request().postDataJSON() as { deliveryDate?: string; productIds?: string[] };
    calls.push({ deliveryDate: body.deliveryDate, productIds: body.productIds });
    // 서버 규칙 흉내: 배송일이 없거나 행사 마지막 날(2099-01-05) 이전이면 행사가, 그 뒤 배송일이면 정가
    const promo = !body.deliveryDate || body.deliveryDate <= "2099-01-05";
    return route.fulfill({ json: { lines: [egg(promo ? 6500 : 7150, promo)], page: 1, hasMore: false, marketPriceNotice: "" } });
  });
  await page.route("**/api/storefront", (route) => route.fulfill({ json: { store, orders: [], preferences: [], historyPage: 1, historyHasMore: false } }));
  await page.goto("/store#synthetic-catalog-token");
  await storeTab(page, "주문").click();
  if (width >= 1024) await page.getByRole("button", { name: "격자형", exact: true }).click();
  await expect(page.getByText("합성 왕란", { exact: true })).toBeVisible();
  await expect(page.getByText("7,150원").first()).toBeVisible();
  await page.screenshot({path:'r25-proof/2774-'+width+'-before.png',animations:'disabled',fullPage:true});
  await expect(page.getByText("6,500원")).toHaveCount(0);
  expect(calls.at(-1)?.deliveryDate).toBe("2099-01-06");
  await page.getByRole("button", { name: "합성 왕란 수량 늘리기" }).click();
  await expect(page.getByText("확정된 품목 합계 7,150원")).toBeVisible();
  await page.screenshot({path:'r25-proof/2774-'+width+'-after.png',animations:'disabled',fullPage:true});
});

// U6: 상품 목록·장바구니 금액은 부가세 포함가를 크게, 공급가·부가세는 작게
for (const width of [1440, 1024, 390]) test(`금액 기준 통일: 부가세 포함가 크게 (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const oil = { productId: "oil", name: "합성 대두유", category: "합성분류", brand: "", spec: "18L", unit: "통", isMarket: false, taxType: "taxable", price: 41800, todayBasePrice: null, lastDispatch: null };
  await page.route("**/api/storefront/catalog", (route) => route.fulfill({ json: { lines: [oil], page: 1, hasMore: false, marketPriceNotice: "" } }));
  await page.route("**/api/storefront", (route) => route.fulfill({ json: { store, orders: [], preferences: [], historyPage: 1, historyHasMore: false } }));
  await page.goto("/store#synthetic-catalog-token");
  await storeTab(page, "주문").click();
  if (width >= 1024) await page.getByRole("button", { name: "격자형", exact: true }).click();
  await expect(page.getByText("45,980원").first()).toBeVisible();
  await expect(page.getByTestId("price-basis").first()).toContainText("공급가 41,800원 + 부가세 4,180원");
  await page.getByRole("button", { name: "합성 대두유 수량 늘리기" }).click();
  await expect(page.getByTestId("cart-line-amount")).toHaveText("45,980원 × 1 = 45,980원");
});
