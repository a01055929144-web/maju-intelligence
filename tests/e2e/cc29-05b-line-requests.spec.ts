import { expect, test } from "@playwright/test";

// CC29-05 ②: 품목 요청사항 — 장바구니 줄마다 "요청 추가", 제출과 함께 보내고, 서버 저장이 실패하면 [요청사항만 다시 저장].
function payload(lineRequestsEnabled: boolean) {
  return {
    ...(lineRequestsEnabled ? { lineRequestsEnabled: true } : {}),
    store: {
      title: "합성 주문", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "서울 마포구 합성로 1 2층",
      version: 1, validUntil: "2099-12-31", priceAvailable: true, canOrder: true, nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05",
      deliveryGuide: "오늘 주문하면 내일 배송", deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] },
      notice: "", marketPriceNotice: "", policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "23:59", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 },
      lines: [{ key: "product:", productId: "60000000-0000-4000-8000-000000000001", promotionId: null, name: "합성 양파", category: "농산", brand: "", spec: "10kg", unit: "망", badge: "", taxType: "exempt", unitPrice: 12000, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null }],
    },
    orders: [], preferences: [], historyPage: 1, historyHasMore: false,
  };
}

test("요청 추가 → 주문과 함께 전송 → 서버 저장 실패 시 [요청사항만 다시 저장]", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  let put: Record<string, unknown> | null = null;
  let retry: Record<string, unknown> | null = null;
  await page.route("**/api/storefront", (route) => {
    if (route.request().method() === "PUT") {
      put = route.request().postDataJSON();
      return route.fulfill({ json: { result: { id: "70000000-0000-4000-8000-000000000001", revision: 1 }, lineRequests: "failed" } });
    }
    return route.fulfill({ json: payload(true) });
  });
  await page.route("**/api/storefront/line-requests", (route) => { retry = route.request().postDataJSON(); return route.fulfill({ json: { lineRequests: "saved" } }); });
  await page.goto("/store?view=order#synthetic-lr");
  await page.getByRole("button", { name: "격자형", exact: true }).click();
  await page.getByRole("button", { name: "합성 양파 수량 늘리기" }).click();
  await page.getByText("＋ 품목 요청사항", { exact: true }).click();
  await page.getByLabel("합성 양파 기타 요청").fill("작은 것으로 부탁");
  await page.getByRole("button", { name: "후결제로 주문 신청", exact: true }).click();
  await expect(page.getByRole("button", { name: "요청사항만 다시 저장" })).toBeVisible();
  expect((put as unknown as { lineRequests?: unknown })?.lineRequests).toEqual([{ productId: "60000000-0000-4000-8000-000000000001", promotionId: null, memo: "작은 것으로 부탁" }]);
  await page.getByRole("button", { name: "요청사항만 다시 저장" }).click();
  await expect(page.getByText("품목 요청사항을 저장했습니다.")).toBeVisible();
  expect(retry).toMatchObject({ orderId: "70000000-0000-4000-8000-000000000001", expectedRevision: 1, lineRequests: [{ memo: "작은 것으로 부탁" }] });
  await expect(page.getByRole("button", { name: "요청사항만 다시 저장" })).toHaveCount(0);
});

test("플래그가 꺼진 화면에는 요청 추가가 없고 제출에도 lineRequests 가 안 간다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  let put: Record<string, unknown> | null = null;
  await page.route("**/api/storefront", (route) => {
    if (route.request().method() === "PUT") { put = route.request().postDataJSON(); return route.fulfill({ json: { result: { id: "70000000-0000-4000-8000-000000000002", revision: 1 } } }); }
    return route.fulfill({ json: payload(false) });
  });
  await page.goto("/store?view=order#synthetic-lr-off");
  await page.getByRole("button", { name: "격자형", exact: true }).click();
  await page.getByRole("button", { name: "합성 양파 수량 늘리기" }).click();
  await expect(page.getByText("＋ 품목 요청사항", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "후결제로 주문 신청", exact: true }).click();
  await expect.poll(() => put !== null).toBe(true);
  expect(put).not.toHaveProperty("lineRequests");
});
