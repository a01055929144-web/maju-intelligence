import { expect, test, type Page } from "@playwright/test";

// R32 FO-1: 합성 데이터만 쓴다. 플래그 응답 값(firstOrderV2Enabled)으로 새 화면/기존 화면을 가른다.
async function setup(page: Page, firstOrderV2Enabled: boolean, width = 390) {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  const line = (id: string, name: string, extra: object = {}) => ({ key: `${id}:`, productId: id, promotionId: null, name, category: "농산", brand: "", spec: "1kg", unit: "봉", badge: "",
    taxType: "exempt", unitPrice: 1000, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null, ...extra });
  await page.route("**/api/storefront", route => route.fulfill({ json: {
    mobileOrderPages: true, ...(firstOrderV2Enabled ? { firstOrderV2Enabled: true } : {}),
    store: { source: "document", title: "합성 단가표", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "합성 주소", companyPhone: "02-000-0000",
      version: 1, validUntil: "2099-12-31", priceAvailable: true, canOrder: true, nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05", notice: "", marketPriceNotice: "",
      policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 1, cutoffTime: "23:00", minimumAmount: 5000, minimumPolicy: "block", deliveryFee: 0 },
      lines: [line("onion", "합성 양파"), line("leek", "합성 대파"), line("beef", "합성 소고기", { category: "육류", productCutoff: { cutoffAtKst: "2099-01-04T14:00:00+09:00", daysBefore: 1, time: "14:00" } })] },
    preferences: [], orders: [], historyPage: 1, historyHasMore: false,
  } }));
  await page.goto("/store?view=order#synthetic-first-order");
}

test("FO-1 플래그가 켜지면 품목 검색·선주문 배지·최소 금액 안내가 보인다 (390)", async ({ page }, info) => {
  await setup(page, true);
  const picker = page.getByTestId("first-order-picker");
  await expect(picker).toBeVisible();
  await expect(picker.getByText("합성 유통이 보낸 단가표")).toBeVisible();
  await expect(picker.getByText("선주문 · 전날 14시")).toBeVisible();
  await picker.getByRole("searchbox", { name: "품목 검색" }).fill("대파");
  await expect(picker.getByRole("list", { name: "주문 품목" }).getByRole("listitem")).toHaveCount(1);
  await picker.getByRole("button", { name: "합성 대파 더하기" }).click();
  await picker.getByRole("button", { name: "합성 대파 더하기" }).click();
  await expect(page.getByTestId("first-order-note")).toHaveText("3,000원 더 담으면 배송돼요 (최소 5,000원)");
  await picker.getByRole("searchbox", { name: "품목 검색" }).fill("");
  await picker.getByRole("button", { name: "합성 양파 더하기" }).click();
  await picker.getByRole("button", { name: "합성 양파 더하기" }).click();
  await picker.getByRole("button", { name: "합성 양파 더하기" }).click();
  await expect(page.getByTestId("first-order-note")).toContainText("배송 가능");
  await expect(picker.getByRole("button", { name: /5개 담음 · 확인하기/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
  await page.screenshot({ path: info.outputPath("first-order-pick-390.png") });
  await picker.getByRole("button", { name: /확인하기/ }).click();
  await expect(page.getByRole("heading", { name: "장바구니" }).first()).toBeVisible();
});

for (const width of [390, 1440]) test(`FO-1 플래그가 꺼져 있으면 기존 주문 화면 그대로다 (${width})`, async ({ page }, info) => {
  await setup(page, false, width);
  await expect(page.getByTestId("first-order-picker")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "주문하기" })).toBeVisible();
  await page.screenshot({ path: info.outputPath(`first-order-flag-off-${width}.png`) });
});
