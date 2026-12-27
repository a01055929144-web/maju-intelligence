import { expect, test, type Page } from "@playwright/test";

// R32 FO-1: 합성 데이터만 쓴다. 플래그 응답 값(firstOrderV2Enabled)으로 새 화면/기존 화면을 가른다.
async function setup(page: Page, firstOrderV2Enabled: boolean, width = 390, extra: object = {}) {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  const line = (id: string, name: string, extra: object = {}) => ({ key: `${id}:`, productId: id, promotionId: null, name, category: "농산", brand: "", spec: "1kg", unit: "봉", badge: "",
    taxType: "exempt", unitPrice: 1000, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null, ...extra });
  await page.route("**/api/storefront", route => route.fulfill({ json: {
    mobileOrderPages: true, ...extra, ...(firstOrderV2Enabled ? { firstOrderV2Enabled: true } : {}),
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
  await expect(page.getByRole("region", { name: "담은 품목 확인" })).toBeVisible();
});

test("FO-2 비로그인은 카카오로 시작하고 담은 것을 로그인 후 보관함에도 남긴다", async ({ page }, info) => {
  await setup(page, true, 390, { memberLogin: { enabled: true, companyId: "00000000-0000-4000-8000-000000000001", storeAccountId: "20000000-0000-4000-8000-000000000001" }, lineRequestsEnabled: true });
  const picker = page.getByTestId("first-order-picker");
  await picker.getByRole("button", { name: "합성 양파 더하기" }).click();
  await picker.getByRole("button", { name: "합성 양파 더하기" }).click();
  await picker.getByRole("button", { name: "합성 대파 더하기" }).click();
  await picker.getByRole("button", { name: "합성 대파 더하기" }).click();
  await picker.getByRole("button", { name: "합성 대파 더하기" }).click();
  await picker.getByRole("button", { name: /확인하기/ }).click();
  const sheet = page.getByRole("region", { name: "담은 품목 확인" });
  await expect(sheet.getByText("합성 양파 ×2")).toBeVisible();
  await expect(sheet.getByText("합성 대파 ×3")).toBeVisible();
  await sheet.getByText("＋ 품목 요청사항").first().click();
  await sheet.getByLabel("합성 양파 기타 요청").fill("큰 것으로");
  await expect(sheet.getByText("5,000원", { exact: true })).toBeVisible();
  await expect(sheet.getByText("2,000원", { exact: true })).toBeVisible();
  await expect(page.getByText("주문하려면 매장 로그인")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("first-order-sheet-390.png") });
  const start = sheet.getByRole("button", { name: "카카오로 시작하고 주문 보내기" });
  await expect(start).toBeEnabled();
  await page.route("**/api/auth/kakao/start**", route => route.fulfill({ body: "ok" }));
  await start.click();
  const kept = await page.evaluate(() => localStorage.getItem("maju:store-cart:00000000-0000-4000-8000-000000000001:20000000-0000-4000-8000-000000000001"));
  expect(JSON.parse(kept ?? "{}")).toEqual({ "onion:": 2, "leek:": 3 });
});

test("FO-2 로그인한 매장은 시트에서 바로 주문을 보낸다", async ({ page }) => {
  await setup(page, true, 390);
  let posted = 0;
  await page.route("**/api/storefront", async (route, request) => { if (request.method() === "PUT") { posted++; return route.fulfill({ status: 500, json: { message: "합성 접수 실패" } }); } return route.fallback(); });
  const picker = page.getByTestId("first-order-picker");
  for (let i = 0; i < 5; i++) await picker.getByRole("button", { name: "합성 양파 더하기" }).click();
  await picker.getByRole("button", { name: /확인하기/ }).click();
  const sheet = page.getByRole("region", { name: "담은 품목 확인" });
  await expect(sheet.getByRole("button", { name: "카카오로 시작하고 주문 보내기" })).toHaveCount(0);
  await sheet.getByRole("button", { name: "주문 보내기" }).click();
  await expect.poll(() => posted).toBe(1);
  await expect(sheet.getByText("합성 접수 실패")).toBeVisible();
  await sheet.getByRole("button", { name: "더 담기" }).first().click();
  await expect(picker).toBeVisible();
});

for (const width of [390, 1440]) test(`FO-1 플래그가 꺼져 있으면 기존 주문 화면 그대로다 (${width})`, async ({ page }, info) => {
  await setup(page, false, width);
  await expect(page.getByTestId("first-order-picker")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "주문하기" })).toBeVisible();
  await page.screenshot({ path: info.outputPath(`first-order-flag-off-${width}.png`) });
});

test("FO-4 마감이 지나 주문이 실패하면 다음 배송일 제안과 전화를 보여 준다", async ({ page }, info) => {
  await setup(page, true, 390, {});
  const picker = page.getByTestId("first-order-picker");
  await page.route("**/api/storefront", async (route, request) => {
    if (request.method() === "PUT") return route.fulfill({ status: 409, json: { message: "주문 마감이 지났습니다." } });
    return route.fallback();
  });
  for (let i = 0; i < 5; i++) await picker.getByRole("button", { name: "합성 양파 더하기" }).click();
  await picker.getByRole("button", { name: /확인하기/ }).click();
  await page.getByRole("region", { name: "담은 품목 확인" }).getByRole("button", { name: "주문 보내기" }).click();
  const card = page.getByTestId("send-failure-card");
  await expect(card).toContainText("주문을 보내지 못했어요");
  await expect(card).toContainText("마감(밤 11시)이 지나");
  await expect(card.getByRole("link", { name: "전화" })).toHaveAttribute("href", "tel:02-000-0000");
  await page.screenshot({ path: info.outputPath("first-order-send-failure-390.png") });
});

test("FO-4 인터넷이 끊기면 안내 카드를 보이고 담은 품목은 그대로 둔다", async ({ page, context }, info) => {
  await setup(page, true, 390, {});
  const picker = page.getByTestId("first-order-picker");
  for (let i = 0; i < 5; i++) await picker.getByRole("button", { name: "합성 양파 더하기" }).click();
  await context.setOffline(true);
  await expect(page.getByTestId("offline-card")).toContainText("인터넷이 끊겼어요");
  await picker.getByRole("button", { name: /확인하기/ }).click();
  await expect(page.getByRole("region", { name: "담은 품목 확인" }).getByRole("button", { name: "주문 보내기" })).toBeDisabled();
  await page.screenshot({ path: info.outputPath("first-order-offline-390.png") });
  await context.setOffline(false);
  await expect(page.getByTestId("offline-card")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "담은 품목 확인" }).getByText("합성 양파 ×5")).toBeVisible();
});

test("FO-4 단가표 기간이 지나면 안내 카드가 보인다", async ({ page }, info) => {
  await setup(page, true, 390, {});
  await page.unroute("**/api/storefront");
  await page.route("**/api/storefront", route => route.fulfill({ json: {
    mobileOrderPages: true, firstOrderV2Enabled: true,
    store: { source: "document", title: "합성 정기 단가표", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "합성 주소", version: 1, validUntil: "2026-11-30",
      priceAvailable: false, canOrder: false, nextDeliveryDate: null, selectedDeliveryDate: "", notice: "", marketPriceNotice: "",
      policy: { weekdays: [1], holidays: [], cutoffDaysBefore: 1, cutoffTime: "23:00", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 }, lines: [] },
    preferences: [], orders: [], historyPage: 1, historyHasMore: false,
  } }));
  await page.goto("/store?view=order#synthetic-expired");
  const card = page.getByTestId("expired-price-card");
  await expect(card).toContainText("합성 정기 단가표는 11월 30일에 끝났어요");
  await page.screenshot({ path: info.outputPath("first-order-expired-390.png") });
});

test("12/28: 행사 품목은 맨 위에 행사 배지로 보인다 (390)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const line = (id: string, name: string, extra: object = {}) => ({ key: `${id}:`, productId: id, promotionId: null, name, category: "농산", brand: "", spec: "1kg", unit: "봉", badge: "",
    taxType: "exempt", unitPrice: 1000, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null, ...extra });
  await page.route("**/api/storefront", route => route.fulfill({ json: {
    mobileOrderPages: true, firstOrderV2Enabled: true,
    store: { source: "document", title: "합성 단가표", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "합성 주소", companyPhone: "02-000-0000",
      version: 1, validUntil: "2099-12-31", priceAvailable: true, canOrder: true, nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05", notice: "", marketPriceNotice: "",
      policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 1, cutoffTime: "23:00", minimumAmount: 0, minimumPolicy: "block", deliveryFee: 0 },
      lines: [line("onion", "합성 양파"), line("leek", "합성 대파"),
        { ...line("egg", "합성 계란"), key: "egg:p1", promotionId: "p1", badge: "행사" }] },
    preferences: [], orders: [], historyPage: 1, historyHasMore: false,
  } }));
  await page.goto("/store?view=order#synthetic-first-order");
  const items = page.getByTestId("first-order-picker").getByRole("list", { name: "주문 품목" }).getByRole("listitem");
  await expect(items).toHaveCount(3);
  await expect(items.first()).toContainText("합성 계란");
  await expect(items.first().getByText("행사", { exact: true })).toBeVisible();
  await expect(items.nth(1)).toContainText("합성 양파");
});
