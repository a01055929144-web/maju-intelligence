import { expect, test } from "@playwright/test";

test("CX-153 mobile order moves through cart, confirmation, and receipt", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2099-01-05T09:00:00+09:00"));
  const payload = {
    mobileOrderPages: true,
    mobileShellV2: true,
    store: {
      title: "합성 모바일 주문", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "서울 마포구 합성로 1 2층",
      version: 1, validUntil: "2099-12-31", priceAvailable: true, canOrder: true, nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05",
      deliveryGuide: "오늘 주문하면 내일 배송", deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] },
      notice: "", marketPriceNotice: "", policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "23:59", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 },
      lines: [{ key: "product:", productId: "product", promotionId: null, name: "합성 양파", category: "농산", brand: "", spec: "10kg", unit: "망", badge: "", taxType: "exempt", unitPrice: 12000, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null }],
    },
    deliveryEdit: { companyId: "00000000-0000-4000-8000-000000000001", storeAccountId: "20000000-0000-4000-8000-000000000001" },
    orders: [
      { id: "CX153-TODAY", deliveryDate: "2099-01-05", status: "in_delivery", knownTotal: 12000, requestMemo: "", marketPricePending: false, submittedAt: "2099-01-04T00:00:00Z", revision: 1, lines: [{ product_id: "product", promotion_id: null, product_name: "합성 양파", quantity: 1, sales_unit: "망", unit_price: 12000, total_amount: 12000 }] },
      { id: "CX153-LAST", deliveryDate: "2098-12-31", status: "delivered", knownTotal: 12000, requestMemo: "", marketPricePending: false, submittedAt: "2098-12-30T00:00:00Z", revision: 1, lines: [{ product_id: "product", promotion_id: null, product_name: "합성 양파", quantity: 1, sales_unit: "망", unit_price: 12000, total_amount: 12000 }] },
    ] as Array<{ id: string; deliveryDate: string; status: string; knownTotal: number; requestMemo: string; marketPricePending: boolean; submittedAt: string; revision: number; lines: Array<{ product_id: string; promotion_id: string | null; product_name: string; quantity: number; sales_unit: string; unit_price: number; total_amount: number }> }>, preferences: [], historyPage: 1, historyHasMore: false,
  };
  let submitted = 0;
  await page.route("**/api/storefront", route => {
    if (route.request().method() === "PUT") {
      submitted++;
      payload.orders = [{ id: "CX153-ORDER-1", deliveryDate: "2099-01-05", status: "submitted", knownTotal: 12000, requestMemo: "", marketPricePending: false, submittedAt: "2099-01-01T00:00:00Z", revision: 1, lines: [] }];
      return route.fulfill({ json: { result: { id: "CX153-ORDER-1" } } });
    }
    return route.fulfill({ json: payload });
  });

  await page.goto("/store#synthetic-cx153");
  await expect(page.getByRole("region", { name: "오늘 배송" })).toContainText("배송 중 · 1품목");
  await page.getByRole("button", { name: "주문하기", exact: true }).click();
  await page.getByRole("button", { name: "합성 양파 수량 늘리기" }).click();
  await expect(page.getByTestId("order-dock-summary")).toContainText("1품목 · 합계 12,000원");
  await page.getByRole("button", { name: "매장 홈으로" }).click();
  await page.getByRole("button", { name: "지난번이랑 똑같이 주문" }).click();
  await expect(page.getByTestId("order-dock-summary")).toContainText("1품목 · 합계 12,000원");

  await page.reload();
  await page.getByRole("button", { name: "주문하기", exact: true }).click();
  await page.getByRole("button", { name: "장바구니", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "장바구니" })).toContainText("합성 양파");
  await page.getByRole("button", { name: "주문 확인으로" }).click();
  await expect(page.getByRole("region", { name: "주문 확인" })).toContainText("서울 마포구 합성로 1 2층");
  await expect(page.getByRole("region", { name: "주문 확인" })).toContainText("합계 12,000원");
  await page.getByRole("button", { name: "주문 접수" }).click();
  await expect(page.getByRole("region", { name: "접수 완료" })).toContainText("CX153-ORDER-1");
  await expect(page.getByRole("region", { name: "접수 완료" })).toContainText("12,000원");
  await page.getByRole("button", { name: "배송 현황 보기" }).click();
  await expect(page.getByRole("region", { name: "배송 확인" })).toContainText("CX153-ORDER-1");
  await expect(page.locator('li[aria-current="step"]')).toHaveText("접수됨");
  expect(submitted).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
});

test("PC store order uses the existing confirmation step", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const productName = "합성 아주 긴 상품명 양파 특대 포장";
  const payload = {
    mobileOrderPages: true,
    store: {
      title: "합성 PC 주문", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "서울 마포구 합성로 1 2층",
      version: 1, validUntil: "2099-12-31", priceAvailable: true, canOrder: true, nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05",
      deliveryGuide: "오늘 주문하면 내일 배송", deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] },
      notice: "", marketPriceNotice: "", policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "23:59", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 },
      lines: [{ key: "product:", productId: "product", promotionId: null, name: productName, category: "농산", brand: "", spec: "10kg", unit: "망", badge: "", taxType: "exempt", unitPrice: 12000, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null }],
    },
    orders: [], preferences: [], historyPage: 1, historyHasMore: false,
  };
  let submitted = 0;
  await page.route("**/api/storefront", route => {
    if (route.request().method() === "PUT") { submitted++; return route.fulfill({ json: { result: { id: "PC-ORDER-1" } } }); }
    return route.fulfill({ json: payload });
  });

  await page.goto("/store#synthetic-pc-confirm");
  await page.getByRole("button", { name: "주문하기", exact: true }).click();
  const table = page.getByRole("table");
  const name = table.getByText(productName, { exact: true });
  await expect(name).toBeVisible();
  expect(await name.evaluate(element => element.scrollHeight <= element.clientHeight + 1)).toBe(true);
  expect(await table.evaluate(element => element.parentElement!.scrollWidth <= element.parentElement!.clientWidth + 1)).toBe(true);
  const quantity = page.getByRole("textbox", { name: `${productName} 수량` });
  await quantity.fill("1");
  const cart = page.getByRole("complementary", { name: "장바구니" });
  await cart.getByRole("button", { name: "주문 확인으로" }).click();
  const confirm = page.getByRole("region", { name: "주문 확인" });
  const lines = confirm.getByRole("region", { name: "주문 품목 확인" });
  await expect(lines).toContainText(`${productName} · 1망`);
  await expect(lines).toContainText("12,000원");
  await expect(confirm).toContainText("서울 마포구 합성로 1 2층");
  await expect(confirm).toContainText("합계 12,000원");
  await confirm.getByRole("button", { name: "주문 접수" }).click();
  await expect(page.getByRole("heading", { name: "주문 내역" })).toBeVisible();
  expect(submitted).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
});

// U7: 적치 위치·배송 연락처가 빠지면 모바일 주문 확인 단계에서 주문 접수 대신 "배송 정보 입력"
test("U7 mobile order is blocked until delivery info is complete", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const payload = {
    mobileOrderPages: true,
    store: {
      title: "합성 모바일 주문", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "서울 마포구 합성로 1 2층",
      version: 1, validUntil: "2099-12-31", priceAvailable: true, canOrder: true, nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05",
      deliveryGuide: "오늘 주문하면 내일 배송", deliveryInfo: { missing: [{ key: "accessNote", label: "적치 위치" }, { key: "deliveryContactPhone", label: "배송 연락처" }] }, deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] },
      notice: "", marketPriceNotice: "", policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "23:59", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 },
      lines: [{ key: "product:", productId: "product", promotionId: null, name: "합성 양파", category: "농산", brand: "", spec: "10kg", unit: "망", badge: "", taxType: "exempt", unitPrice: 12000, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null }],
    },
    deliveryEdit: { companyId: "00000000-0000-4000-8000-000000000001", storeAccountId: "20000000-0000-4000-8000-000000000001" },
    orders: [] as Array<{ id: string; deliveryDate: string; status: string; knownTotal: number; requestMemo: string; marketPricePending: boolean; submittedAt: string; revision: number; lines: unknown[] }>, preferences: [], historyPage: 1, historyHasMore: false,
  };
  let submitted = 0;
  await page.route("**/api/storefront", route => {
    if (route.request().method() === "PUT") { submitted++; return route.fulfill({ status: 422, json: { message: "배송 정보를 먼저 입력해 주세요" } }); }
    return route.fulfill({ json: payload });
  });
  await page.goto("/store#synthetic-u7");
  await page.getByRole("button", { name: "주문하기", exact: true }).click();
  await page.getByRole("button", { name: "합성 양파 수량 늘리기" }).click();
  await page.getByRole("button", { name: "주문하기", exact: true }).click();
  const confirm = page.getByRole("region", { name: "주문 확인" });
  await expect(confirm).toContainText("빠진 항목: 적치 위치, 배송 연락처");
  await expect(confirm.getByRole("button", { name: "배송 정보 입력" })).toBeVisible();
  await expect(confirm.getByRole("button", { name: "주문 접수" })).toBeDisabled();
  expect(submitted).toBe(0);
});
