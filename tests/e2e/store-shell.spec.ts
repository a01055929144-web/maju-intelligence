import { expect, test } from "@playwright/test";
import { storeTab } from "./store-tab";

// CX-11: 매장 PC 셸(사이드바·제목줄). 휴대폰(≤640px)은 기존 하단 탭을 그대로 쓴다.
const storefront = {
  store: { title: "합성 공개 단가표", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "합성 주소", version: 2, validUntil: "2099-12-31", priceAvailable: true, canOrder: false, deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] }, nextDeliveryDate: null, selectedDeliveryDate: "2099-01-01", notice: "", marketPriceNotice: "", policy: { weekdays: [], holidays: [], cutoffDaysBefore: 1, cutoffTime: "22:00", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 }, lines: [{ key: "product", productId: "product", promotionId: null, name: "합성 미림", brand: "", spec: "18L", unit: "통", badge: "", taxType: "exempt", unitPrice: 1000, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null }] },
  orders: [], preferences: [], historyPage: 1, historyHasMore: false,
};

for (const homeV2 of [false, true]) for (const width of [1440, 390]) test(`S3-07 hides prices for an authenticated store at ${width}px with home v2 ${homeV2}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.route("**/api/storefront", route => route.fulfill({ json: {
    ...storefront,
    homeV2,
    catalogPriceVisible: false,
    orderDetailsEnabled: true,
    store: { ...storefront.store, canOrder: true, policy: { ...storefront.store.policy, weekdays: [0, 1, 2, 3, 4, 5, 6] }, lines: storefront.store.lines.map(line => ({ ...line, unitPrice: null })) },
    orders: [{ id: "hidden-order", status: "received", deliveryDate: "2099-01-02", knownTotal: null, requestMemo: "합성 문 앞 배송",
      marketPricePending: false, submittedAt: "2099-01-01T00:00:00Z", revision: 1,
      lines: [{ id: "hidden-line", product_name: "합성 긴 이름의 가격 비공개 품목", specification: "18L", sales_unit: "통", quantity: 2, unit_price: null, total_amount: null }] }],
  } }));
  await page.goto("/store?view=order#synthetic-hidden-catalog-price");
  await expect(page.getByText("이 매장은 상품 단가와 주문 금액을 표시하지 않습니다. 주문 금액은 유통사가 확인합니다.")).toBeVisible();
  await expect(page.getByText("합성 미림", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("1,000원", { exact: true })).toHaveCount(0);
  if (homeV2) {
    const add = page.getByRole("button", { name: "합성 미림 1통 담기", exact: true });
    await expect(add).toBeVisible({ timeout: 5_000 });
    await add.click();
  } else {
    await page.getByLabel("합성 미림 수량", { exact: true }).fill("1");
  }
  await expect(page.getByRole("button", { name: "후결제로 주문 신청" })).toBeEnabled();
  await storeTab(page, "내역").click();
  if (homeV2) {
    const history = page.getByRole("region", { name: "주문 내역 목록", exact: true });
    const row = history.getByTestId("store-history-v2-row").filter({ hasText: "합성 긴 이름의 가격 비공개 품목" });
    await expect(row).toContainText("가격 비공개");
    await row.getByRole("button", { name: /합성 긴 이름의 가격 비공개 품목 2통/ }).click();
    await expect(history.getByRole("list", { name: "주문 품목 전체" }).getByText("합성 긴 이름의 가격 비공개 품목 2통", { exact: false })).toBeVisible();
    await expect(page.locator('tr[data-store-order-id="hidden-order"]')).toHaveCount(0);
  } else {
    const history = page.locator('tr[data-store-order-id="hidden-order"]');
    await expect(history.getByText("1개 품목", { exact: true })).toBeVisible();
    await expect(history.getByText("가격 비공개", { exact: true })).toBeVisible();
    const detail = page.getByLabel("주문 상세 hidden-order", { exact: true });
    await expect(detail).toBeVisible();
    await detail.locator(":scope > summary").click();
    await expect(detail.getByText("합성 긴 이름의 가격 비공개 품목", { exact: false })).toBeVisible();
    await expect(detail.getByText("2통", { exact: true })).toBeVisible();
  }
  await expect(page.getByText("1,000원", { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
});

for (const width of [1440, 390]) test(`S4 fixed items stay separate until added at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  let writes = 0;
  await page.route("**/api/storefront", route => route.fulfill({ json: {
    ...storefront,
    fixedOrderBoardEnabled: true,
    store: { ...storefront.store, canOrder: true, policy: { ...storefront.store.policy, weekdays: [0, 1, 2, 3, 4, 5, 6] } },
    preferences: [
      { productId: "missing-product", sortOrder: 0, defaultQuantity: 9, isFavorite: false, isHidden: false, willNotOrder: false },
      { productId: "product", sortOrder: 1, defaultQuantity: 2, isFavorite: false, isHidden: false, willNotOrder: false },
    ],
  } }));
  await page.route("**/api/storefront/fixed-board", route => { writes++; return route.abort(); });
  await page.goto("/store?view=home#synthetic-fixed-items");
  const fixed = page.getByRole("region", { name: "고정 품목", exact: true });
  await expect(fixed).toBeVisible();
  await expect(fixed.getByText("합성 미림", { exact: false })).toHaveCount(1);
  await expect(fixed).toContainText("기본 2통");
  expect(await fixed.evaluate(element => element.parentElement?.firstElementChild === element)).toBe(true);
  await expect(page.getByRole("textbox", { name: "합성 미림 수량", exact: true })).toHaveCount(0);
  await fixed.getByRole("button", { name: "기본 수량 담기", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "합성 미림 수량", exact: true })).toHaveValue("2");
  expect(writes).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
});

for (const width of [1440, 1920, 390]) test(`CX-153 shared store shell at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.route("**/api/store/information?**", route => route.fulfill({ json: {
    businessRegistrationNumber: "0000000000", canEdit: true, phone: "",
    representativeName: "합성 점주", storeName: "합성 가 매장",
  } }));
  await page.goto("/store?fixture=s1-single");
  const nav = page.getByRole("navigation", { name: width === 390 ? "매장 메뉴" : "주요 작업공간" });
  await expect(nav).toBeVisible();
  if (width === 390) {
    await expect(nav.getByRole("link")).toHaveCount(4);
    await expect(page.locator("header:visible").getByText("합성 가 매장", { exact: true })).toBeVisible();
    await expect(page.locator("header:visible").getByRole("button", { name: /매장 고르기/ })).toHaveCount(0);
    await nav.getByRole("link", { name: "내 매장", exact: true }).click();
    await expect(page.locator("header:visible").getByText("합성 가 매장", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "원가관리", exact: true }).click();
    await expect(page.locator("header:visible").getByText("합성 가 매장", { exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "내 매장", exact: true })).toHaveAttribute("aria-current", "page");
  } else {
    await expect(page.getByRole("heading", { name: "MAJU 매장", exact: true })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "데이터", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "매장 정보", exact: true })).toBeVisible();
    const workspace = page.getByTestId("store-member-workspace");
    expect((await workspace.boundingBox())!.width).toBeGreaterThan(width - 360);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
});

for (const width of [1440, 1920, 390]) test(`store shell navigation keeps token and query at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.route("**/api/storefront", (route) => route.fulfill({ json: storefront }));
  await page.goto("/store?keep=1#synthetic-shell-token");
  const phone = width <= 640;
  const sidebar = page.getByRole("link", { name: "주문", exact: true });
  const bottomTab = page.getByRole("navigation", { name: "매장 메뉴" });
  if (phone) {
    await expect(sidebar).toHaveCount(0);
    await expect(bottomTab).toBeVisible();
    await bottomTab.getByRole("button", { name: "주문", exact: true }).click();
  } else {
    await expect(bottomTab).toBeHidden();
    await expect(sidebar).toBeVisible();
    const workspace = page.locator("main").first();
    expect((await workspace.boundingBox())!.width).toBeLessThanOrEqual(1153);
    await expect(workspace.getByRole("heading", { level: 1, name: "합성 공개 단가표" })).toBeVisible();
    await expect(workspace.getByRole("heading", { level: 2, name: "합성 매장" })).toBeVisible();
    await expect(workspace.getByTestId("store-screen-name")).toHaveText("홈");
    await sidebar.click();
    await expect(workspace.getByTestId("store-screen-name")).toHaveText("주문");
    await expect(workspace.getByText("합성 공개 단가표", { exact: true }).last()).toBeVisible();
  }
  // 사이드바와 하단 탭 모두 ?view=를 기록하되 기존 쿼리와 #토큰은 남긴다(토큰이 사라지면 매장 인증이 풀린다).
  await expect(page).toHaveURL(/\/store\?(?=.*keep=1)(?=.*view=order).*#synthetic-shell-token$/);
  await expect(page.getByText("18L · 통", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
});

for (const width of [1440, 1920, 390]) test(`FO-01 received product entry returns home once at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const phone = width <= 640;
  await page.route("**/api/storefront", route => route.fulfill({ json: {
    ...storefront, store: { ...storefront.store, source: "catalog" }, mobileOrderPages: !phone,
    preferences: [{ productId: "product", isFavorite: true, isHidden: false, willNotOrder: false }],
    orders: [{ id: "past-order", deliveryDate: "2099-01-01", status: "accepted", knownTotal: 1000, requestMemo: "", marketPricePending: false, submittedAt: "2098-12-01T00:00:00.000Z", revision: 1,
      lines: [{ product_id: "product", promotion_id: null, product_name: "합성 미림", quantity: 1, unit_price: 1000, total_amount: 1000 }] }],
  } }));
  await page.route("**/api/storefront/catalog", route => route.fulfill({ json: { page: 1, hasMore: false, marketPriceNotice: "", lines: [
    { productId: "product", name: "합성 미림", category: "공산품 > 조미료", brand: "", spec: "18L", unit: "통", isMarket: false, taxType: "exempt", price: 1000, todayBasePrice: null, lastDispatch: null, badge: "" },
  ] } }));
  await page.goto("/store?products=all&view=order#synthetic-home-token");
  await expect(page.getByText("18L · 통", { exact: true })).toBeVisible();
  if (!phone) {
    await expect(page.getByRole("button", { name: "합성 미림 즐겨찾기", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "격자형", exact: true }).click();
  }
  const products = page.getByRole("list", { name: "주문 품목" });
  const favorite = products.getByRole("button", { name: "합성 미림 즐겨찾기", exact: true });
  await expect(favorite).toHaveAttribute("aria-pressed", "true");
  await favorite.click();
  await expect(favorite).toHaveAttribute("aria-pressed", "false");
  await favorite.click();
  await expect(favorite).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "합성 미림 수량 늘리기" }).click();
  for (const view of ["즐겨찾기", "자주 주문한 품목"]) {
    await page.getByRole("button", { name: view, exact: true }).click();
    await expect(page.getByText("18L · 통", { exact: true })).toBeVisible();
    await expect(page.getByLabel("합성 미림 수량", { exact: true })).toHaveValue("1");
  }
  const navigation = page.getByRole("navigation", { name: phone ? "매장 메뉴" : "주요 작업공간" });
  const home = navigation.getByRole(phone ? "button" : "link", { name: "홈", exact: true });
  await home.click();
  await expect(page.getByText("다음 배송일:", { exact: false })).toBeVisible();
  if (phone) {
    const primary = page.getByRole("button", { name: "주문하기", exact: true });
    await expect(primary).toHaveCount(1);
    await expect(primary).toHaveClass(/bg-teal-700/);
    for (const label of ["주문 품목 전체 보기", "지난번이랑 똑같이 주문", "즐겨찾기 품목 보기"]) {
      await expect(page.getByRole("button", { name: label })).toHaveClass(/whitespace-nowrap/);
    }
  }
  await expect(page.getByText("18L · 통", { exact: true })).toHaveCount(0);
  const order = navigation.getByRole(phone ? "button" : "link", { name: "주문", exact: true });
  await order.click();
  await expect(phone ? page.getByTestId("order-dock-summary") : page.getByRole("complementary", { name: "장바구니" })).toContainText(phone ? "1품목" : "합성 미림");
  await home.click();
  await expect(page.getByText("다음 배송일:", { exact: false })).toBeVisible();
  if (!phone) {
    await expect(page).toHaveURL(/(?=.*products=all)(?=.*view=home).*#synthetic-home-token$/);
    await expect(home).toHaveAttribute("aria-current", "page");
    await page.reload();
    await expect(page.getByText("다음 배송일:", { exact: false })).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
});

for (const width of [1440, 390]) test(`CC29-14 home shows only verified route progress at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.clock.setFixedTime(new Date("2099-01-05T09:00:00+09:00"));
  await page.route("**/api/storefront", route => route.fulfill({ json: {
    ...storefront, mobileOrderPages: true,
    orders: [{ id: "today-order", deliveryDate: "2099-01-05", status: "in_delivery", knownTotal: 1000,
      requestMemo: "", marketPricePending: false, submittedAt: "2099-01-04T00:00:00.000Z", revision: 1,
      routeProgress: { vehicleName: "1호차", stopsBefore: 2, etaMinutes: 16 },
      lines: [{ product_id: "product", promotion_id: null, product_name: "합성 미림", quantity: 1, unit_price: 1000, total_amount: 1000 }] }],
  } }));
  await page.goto("/store?view=home#synthetic-route-progress");
  await expect(page.getByRole("region", { name: "오늘 배송" })).toContainText("1호차 · 2곳 전 · 약 16분 · 배송 중 · 1품목");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
});

for (const width of [1440, 1920, 390]) {
  test(`S-1 member menus open without a storefront token at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route("**/api/storefront", () => { throw new Error("Member views must not request a storefront token"); });
    await page.route("**/api/store/costs?**", route => {
      const query = new URL(route.request().url()).searchParams;
      expect(query.get("companyId")).toBe("00000000-0000-4000-8000-000000000001");
      expect(query.get("storeAccountId")).toBe("20000000-0000-4000-8000-000000000001");
      return route.fulfill({ json: { rows: [], hasMore: false, nextOffset: null } });
    });
    await page.route("**/api/store/information?**", route => route.fulfill({ json: {
      businessRegistrationNumber: "0000000000", canEdit: true, phone: "",
      representativeName: "합성 점주", storeName: "합성 가 매장",
    } }));
    await page.goto("/store?fixture=store-portal-source-document");
    await expect(page.getByText("합성 공개 가입 매장", { exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath(`S-1-before-${width}.png`) });
    await page.goto("/store?fixture=s1-single");
    const nav = page.getByRole("navigation", { name: width === 390 ? "매장 메뉴" : "주요 작업공간" });
    await expect(page.locator("header:visible").getByText("합성 가 매장", { exact: true })).toBeVisible();
    if (width > 640) await expect(page.getByRole("heading", { name: "MAJU 매장", exact: true })).toHaveCount(0);
    const links = width === 390 ? [
      ["주문 내역", "11,100원"], ["내 매장", "구성원 관리"],
    ] : [
      ["주문 내역", "11,100원"],
      ["데이터", "매장 원가관리"], ["매장 정보", "구성원 관리"],
    ];
    if (width === 390) {
      await expect(nav.getByRole("link")).toHaveCount(4);
      await expect(page.locator("header:visible").getByText("합성 가 매장", { exact: true })).toBeVisible();
    }
    for (const [label, evidence] of links) {
      await nav.getByRole("link", { name: label, exact: true }).click();
      await expect(nav.getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
      await expect(page.locator("header:visible").getByText("합성 가 매장", { exact: true })).toBeVisible();
      if (label === "주문 내역") {
        const orderItem = page.getByRole("listitem").filter({ has: page.locator('[data-order-status="submitted"]') });
        await expect(orderItem.locator('[data-order-status="submitted"]')).toHaveText("접수됨");
        await expect(orderItem).toContainText(evidence);
      } else await expect(page.getByText(evidence, { exact: true })).toBeVisible();
      expect(new URL(page.url()).hash).toBe("");
      expect(new URL(page.url()).searchParams.has("storeAccountId")).toBe(false);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
      await page.screenshot({ path: info.outputPath(`S-1-${new URL(page.url()).searchParams.get("view")}-${width}.png`) });
    }
    if (width === 390) {
      await page.getByRole("link", { name: "원가관리", exact: true }).click();
      await expect(page.locator("header:visible").getByText("합성 가 매장", { exact: true })).toBeVisible();
      await expect(nav.getByRole("link", { name: "내 매장", exact: true })).toHaveAttribute("aria-current", "page");
    }
    await nav.getByRole("link", { name: "홈", exact: true }).click();
    await expect(page.locator("header:visible").getByText("합성 가 매장", { exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath(`S-1-home-${width}.png`) });
  });

  test(`S-1 multi-store member selects and remembers an allowed account at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/store?fixture=s1-multi&view=history");
    const header = page.locator("header:visible");
    const picker = header.getByRole("button", { name: "매장 고르기: 합성 가 매장" });
    await expect(page.getByRole("region", { name: "매장 고르기" })).toHaveCount(0);
    await expect(picker).toBeVisible();
    expect((await picker.boundingBox())!.x).toBeLessThan(width / 2);
    await page.screenshot({ path: info.outputPath(`store-first-${width}.png`) });
    await picker.click();
    await expect(page.locator('a[aria-current="true"] svg.lucide-check')).toBeVisible();
    await page.screenshot({ path: info.outputPath(`store-picker-${width}.png`) });
    await expect(page.getByRole("link", { name: /합성 가 매장.*합성 가 유통/ })).toHaveAttribute("aria-current", "true");
    await page.getByRole("link", { name: /합성 나 매장.*합성 나 유통/ }).click();
    await expect(header.getByRole("button", { name: "매장 고르기: 합성 나 매장" })).toBeVisible();
    await page.screenshot({ path: info.outputPath(`store-second-${width}.png`) });
    let orderItem = page.getByRole("listitem").filter({ has: page.locator('[data-order-status="submitted"]') });
    await expect(orderItem.locator('[data-order-status="submitted"]')).toHaveText("접수됨");
    await expect(orderItem).toContainText("22,200원");
    await expect(page.getByText("11,100원", { exact: false })).toHaveCount(0);
    await expect.poll(async () => (await page.context().cookies()).some(cookie => cookie.name === "maju_store_choice")).toBe(true);
    await page.goto("/store?fixture=s1-multi&view=history");
    orderItem = page.getByRole("listitem").filter({ has: page.locator('[data-order-status="submitted"]') });
    await expect(orderItem.locator('[data-order-status="submitted"]')).toHaveText("접수됨");
    await expect(orderItem).toContainText("22,200원");
    await page.goto("/store?fixture=s1-multi&view=history&companyId=00000000-0000-4000-8000-000000000001&storeAccountId=20000000-0000-4000-8000-000000000099");
    await expect(header.getByRole("button", { name: "매장 고르기: 매장 선택" })).toBeVisible();
    await expect(page.getByText("22,200원", { exact: false })).toHaveCount(0);
  });
}

for (const width of [1440, 390]) {
  test(`CX-42 synthetic receipt confirmation is usable at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/store?fixture=s6-history&view=history");
    await expect(page.getByText("배송 완료", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("품목").first()).toBeVisible();
    await page.getByText("주문 상세", { exact: true }).click();
    await expect(page.getByText("합성 친환경 국내산 햇양파 아주 긴 상품 이름")).toBeVisible();
    await expect(page.getByText("오전 배송 후 입구 안쪽에 놓아 주세요.")).toBeVisible();
    await expect(page.getByText("전표 합성-명세서-001 · 11,100원")).toBeVisible();
    await expect(page.getByText("합성 양파 · 10kg · 1 망")).toBeVisible();
    await expect(page.getByText("배송이 완료되었습니다. 사진과 받은 수량을 확인해 주세요.")).toBeVisible();
    await expect(page.getByRole("button", { name: "수량 맞음" })).toBeVisible();
    await page.getByRole("button", { name: "수량 다름" }).click();
    const photo = page.getByLabel("수량 차이 사진");
    const memo = page.getByRole("textbox", { name: "수량 차이 내용" });
    await expect(photo).toBeVisible();
    await expect(memo).toBeVisible();
    await expect(page.getByRole("button", { name: "사진과 메모 보내기" })).toBeDisabled();
    await photo.setInputFiles({ name: "quantity-difference.jpg", mimeType: "image/jpeg", buffer: Buffer.from([1, 2, 3]) });
    await memo.fill("양파 1망 부족");
    await expect(page.getByRole("button", { name: "사진과 메모 보내기" })).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
    await page.screenshot({ path: info.outputPath(`CX-42-receipt-${width}.png`), fullPage: true });
  });

  test(`S-3 received documents stay inside the store at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route("**/api/storefront", route => route.fulfill({ json: {
      ...storefront, store: { ...storefront.store, title: "합성 주문 문서", canOrder: true },
    } }));
    await page.route("**/api/pricing-documents/public", route => route.fulfill({ json: {
      expiresAt: "2099-12-31T15:00:00Z",
      document: {
        title: "합성 공유 문서", companyName: "합성 유통", kind: "sheet", layout: "table",
        publishedAt: "2026-11-16T00:00:00Z", validUntil: "2099-12-31", version: 1, expired: false,
        display: { columns: 1, info: [], productWidth: 65, promoLayout: "table" }, lines: [],
      },
      orderEntry: { available: true, companyName: "합성 유통", title: "합성 공유 문서", version: 1,
        ...(route.request().postDataJSON().token === "synthetic-returning-member" ? { member: true } : {}) },
    } }));
    await page.route("**/api/pricing-documents/order-intent", () => { throw new Error("A received document cannot start signup"); });
    await page.goto("/store?fixture=s1-single");
    const nav = page.getByRole("navigation", { name: width === 390 ? "매장 메뉴" : "주요 작업공간" });
    await page.getByRole("link", { name: /합성 공유 문서/ }).click();
    await expect(page.getByRole("heading", { name: "공유 문서", exact: true })).toBeVisible();
    await expect(page.getByText("합성 공유 문서", { exact: true })).toBeVisible();
    await expect(nav).toBeVisible();
    await expect(page.getByRole("button", { name: "주문·점주 가입 시작" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "이 단가표로 주문하기" })).toHaveAttribute("href", "/store?view=order&fixture=s1-single");
    expect(new URL(page.url()).pathname).toBe("/store");
    expect(new URL(page.url()).hash).toBe("");
    await page.screenshot({ path: info.outputPath(`S-3-shared-${width}.png`) });
    await page.getByRole("link", { name: "받은 문서 목록" }).click();
    await page.getByRole("link", { name: /합성 주문 문서/ }).click();
    await expect(page.getByRole("heading", { name: "합성 주문 문서" })).toBeVisible();
    await expect(page.getByText("18L · 통", { exact: true })).toBeVisible();
    // 12/28: 주문되는 단가표는 홈에서 바로 주문 화면으로(문서 화면을 한 번 더 거치지 않는다).
    await expect(page).toHaveURL(/view=order#synthetic-s1-order$/);
    await expect(nav).toBeVisible();
    await expect(page).not.toHaveURL(/document=/);
    await page.goto("/store?fixture=s1-multi&view=home&companyId=00000000-0000-4000-8000-000000000001&storeAccountId=20000000-0000-4000-8000-000000000002&document=shared-synthetic-s3-share");
    await expect(page.getByRole("alert").filter({ hasText: "받은 문서를 사용할 수 없습니다." })).toBeVisible();
    await page.goto("/pricing-document#synthetic-returning-member");
    await expect(page.getByRole("link", { name: "이 단가표로 주문하기" })).toHaveAttribute("href", "/store?view=order");
    await expect(page.getByRole("button", { name: "주문·점주 가입 시작" })).toHaveCount(0);
  });
}

for (const width of [1440, 390]) {
  test(`S-5 token order uses the shared PC table and keeps the cart at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const product = storefront.store.lines[0];
    const market = { ...product, key: "market", productId: "market", name: "합성 시가 품목", unitPrice: null, isMarketPrice: true };
    let submits = 0;
    await page.route("**/api/storefront", route => {
      if (route.request().method() === "PUT") {
        submits++;
        return route.fulfill({ status: 503, json: { message: "합성 주문 실패" } });
      }
      return route.fulfill({ json: {
        ...storefront, store: { ...storefront.store, canOrder: true,
          policy: { ...storefront.store.policy, weekdays: [0, 1, 2, 3, 4, 5, 6] }, lines: [product, market] },
      } });
    });
    await page.goto("/store?view=order#synthetic-s5-token");
    const cart = page.getByRole("complementary", { name: "장바구니" });
    await expect(cart).toBeVisible();
    if (width === 1440) {
      const table = page.getByRole("table");
      const amount = table.getByRole("textbox", { name: "합성 미림 수량" });
      await amount.fill("2");
      await amount.press("Enter");
      await expect(table.getByRole("textbox", { name: "합성 시가 품목 수량" })).toBeFocused();
      await table.getByRole("textbox", { name: "합성 시가 품목 수량" }).fill("1");
      await table.getByRole("textbox", { name: "합성 시가 품목 수량" }).press("Tab");
      await expect(table.locator("tfoot")).toContainText("2,000원");
      await expect(table.locator("tfoot")).toContainText("표 합계에서 시가 1줄 제외");
      await expect(table.getByText("배송 때 확정")).toBeVisible();
      // U12: 매 줄 같은 값인 유통사 열은 기본 숨김 — 열 편집에서 켤 수 있다.
      await expect(table.getByRole("columnheader", { name: /유통사/ })).toHaveCount(0);
      await page.getByRole("button", { name: "열 편집" }).click();
      const edit = page.getByText("유통사", { exact: true }).locator("..").getByRole("checkbox");
      await edit.check();
      await expect(table.getByRole("columnheader", { name: /유통사/ })).toBeVisible();
      await page.getByRole("button", { name: "열 편집" }).click();
    } else {
      await expect(page.getByRole("table")).toHaveCount(0);
      const plus = page.getByRole("button", { name: "합성 미림 수량 늘리기" });
      await plus.click();
      await plus.click();
      expect((await plus.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await expect(cart).toContainText("합성 미림 · 2통");
    await expect(cart).toContainText("확정된 품목 합계 2,000원");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
    await page.screenshot({ path: info.outputPath(`S-5-order-${width}.png`) });
    await cart.getByRole("button", { name: "후결제로 주문 신청" }).click();
    await expect(page.getByRole("status").filter({ hasText: "합성 주문 실패" })).toBeVisible();
    await expect(cart).toContainText("합성 미림 · 2통");
    expect(submits).toBe(1);
  });
}

// S-6 uses synthetic order snapshots and keeps the self-order switch off.
for (const width of [1440, 390]) test(`R23 store postpayment summary at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await page.goto("/store?fixture=s23-payment&view=history");
  await expect(page.getByRole("region", { name: "후결제 현황" })).toHaveCount(0);
  const strip = page.getByRole("status", { name: "결제일 안내" });
  await expect(strip).toContainText("결제일 1. 31. (토)");
  await expect(strip).toContainText("D-10");
  await expect(strip).toContainText("미결제 11,000원");
  await expect(strip.getByRole("button", { name: "계좌 복사" })).toBeVisible();
  const history = page.getByRole("region", { name: "주문 내역 목록" });
  await expect(history.getByTestId("store-history-v2-row")).toHaveCount(2);
  await expect(page.getByRole("group", { name: "배송일 기간" })).toContainText("이번 달");
  const pending = history.locator('[data-store-order-id="synthetic-payment-pending"]');
  await pending.getByRole("button", { name: "품목 없음", exact: true }).click();
  await expect(pending.locator("xpath=following-sibling::li[1]").getByText("전표 합성-전표-대기", { exact: false })).toBeVisible();
  await expect(history).not.toContainText("결제 대기");
  await expect(history).not.toContainText("매입가");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.screenshot({ path: info.outputPath(`R23-payment-${width}.png`) });
  if (width === 1440) {
    await page.getByRole("button", { name: "지난달", exact: true }).click();
    await expect(page).toHaveURL(/\/store\?fixture=s23-payment&view=history&historyPeriod=previous$/);
    await page.reload();
    await expect(page.getByRole("button", { name: "지난달", exact: true })).toHaveAttribute("aria-pressed", "true");
  }
});

test("R23 payment summary has empty and failure states", async ({ page }) => {
  await page.goto("/store?fixture=s23-payment&view=history&payment=empty");
  await expect(page.getByRole("status", { name: "결제일 안내" })).toHaveCount(0);
  await page.goto("/store?fixture=s23-payment&view=history&payment=error");
  await expect(page.getByRole("status", { name: "결제일 안내" })).toHaveCount(0);
  await expect(page.getByText("결제 현황을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.", { exact: true })).toBeVisible();
});

for (const width of [1440, 390]) {
  test(`S-6 order history shows archived lines at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route("**/api/storefront", () => {
      throw new Error("The history fixture must not request storefront data");
    });
    await page.goto("/store?fixture=s6-history&view=history");
    const historyRow = page.locator("tbody").first().locator("tr").first();
    await expect(historyRow.getByText("2개", { exact: true })).toBeVisible();
    await expect(historyRow).toContainText("11,100원 + 시가");
    await expect(page.getByRole("link", { name: "주문 링크에서 다시 담기" })).toHaveAttribute(
      "href", "/store?view=history#synthetic-s1-order",
    );
    await page.getByText("주문 상세", { exact: true }).click();
    const total = page.getByText("주문 합계").locator("..");
    await expect(total).toContainText("11,100원 + 시가");
    await expect(page.getByRole("region", { name: "배송 현황" })).toBeVisible();
    await expect(page.locator('[data-order-status="delivered"]').first()).toHaveText("배송 완료");
    const orderLines = page.getByRole("region", { name: "주문 품목 2개", exact: true });
    await expect(orderLines.getByText("합성 친환경 국내산 햇양파 아주 긴 상품 이름", { exact: true })).toBeVisible();
    await expect(orderLines.getByText("합성 대파", { exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "수령 확인" })).toBeVisible();
    await expect(page.getByRole("list", { name: "배송 단계" }).locator('[aria-current="step"]')).toContainText("배송 완료");
    const delivery = page.getByRole("region", { name: "배송 현황", exact: true });
    await expect(delivery.getByText("배송 완료 시각", { exact: true })).toBeVisible();
    await expect(delivery).toContainText("26. 11. 18. 오후 7:00");
    await expect(delivery.getByText("확정 호차", { exact: true })).toBeVisible();
    await expect(delivery.getByText("1호차", { exact: true })).toBeVisible();
    await delivery.scrollIntoViewIfNeeded();
    await expect(delivery).toBeInViewport();
    await page.screenshot({ path: info.outputPath(`T7-delivery-completion-${width}.png`), fullPage: width !== 390 });
    await expect(page.getByRole("img", { name: /배송/ })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
    await page.screenshot({ path: info.outputPath(`S-6-history-${width}.png`) });
  });
}

async function openHomeCatalog(page: import("@playwright/test").Page) {
  await expect(page.getByTestId("store-latest-price-sheet")).toHaveCount(0);
  const order = page.getByTestId("store-home-order-card").getByRole("link", { name: "주문하기", exact: true });
  await expect(order).toHaveAttribute("href", "/store?view=order#synthetic-catalog");
  await page.route("**/api/storefront", route => route.fulfill({ json: {
    ...storefront, store: { ...storefront.store, source: "catalog", canOrder: true, lines: [] },
  } }));
  await page.route("**/api/storefront/catalog", route => route.fulfill({ json: { page: 1, hasMore: false, marketPriceNotice: "", lines: [
    { productId: "synthetic-product", name: "합성 미림", category: "합성", brand: "", spec: "18L", unit: "통", isMarket: false, taxType: "exempt", price: 1000, todayBasePrice: null, lastDispatch: null, badge: "", endsOn: null },
  ] } }));
  await order.click();
  await expect(page).toHaveURL(/\/store\?view=order#synthetic-catalog$/);
  const search = page.locator('input[aria-label="상품 검색"]:visible');
  await search.fill("미림");
  await expect(search).toHaveValue("미림");
  await expect(page.getByText("합성 미림", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(page.getByText("1,000원", { exact: true }).filter({ visible: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
}

test("S-4 desktop opens received documents with industry filters and expiry", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/store?fixture=s4-documents");
  await expect(page.getByTestId("store-latest-price-sheet")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "받은 단가표", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "합성 농산 단가표", exact: true })).toBeVisible();
  await expect(page.getByText(/8개 품목/)).toBeVisible();
  await expect(page.getByText(/1일 후 만료 · 단가표가 .*부터 끝납니다/).last()).toBeVisible();
  await expect(page.getByText(/기간 지남 · 유효기간 2000-01-01/)).toBeVisible();
  await expect(page.getByRole("link", { name: "문서 보기" })).toHaveCount(2);
  await expect(page.getByRole("link", { name: "보고 주문" })).toHaveAttribute("href", "/store?view=order#synthetic-s4-valid");
  await expect(page.getByLabel("다음 주문")).toContainText("합성 유통");
  await expect(page.getByText("2099-01-01 22:00")).toBeVisible();
  await expect(page.getByRole("link", { name: "전체 품목으로 주문" })).toHaveAttribute("href", "/store?view=order#synthetic-catalog");
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
  await page.screenshot({ path: info.outputPath("S-4-received-documents-1440.png") });
  await page.getByRole("navigation", { name: "단가표 업종" }).getByRole("link", { name: "주류" }).click();
  await expect(page.getByRole("heading", { name: "합성 농산 단가표", exact: true })).toBeHidden();
  await expect(page.getByRole("heading", { name: "합성 기간 지난 단가표", exact: true })).toBeVisible();
});

for (const width of [1440, 1024]) test(`S14 홈 전체 상품 검색과 단가 ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/store?fixture=s4-documents");
  await openHomeCatalog(page);
});

test("S-4 leaves the mobile member home available", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/store?fixture=s4-documents");
  await expect(page.getByTestId("store-latest-price-sheet")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /^받은 단가표/ }).first()).toBeVisible();
  await expect(page.getByText(/1일 후 만료 · .*부터 끝납니다/).first()).toBeVisible();
  await openHomeCatalog(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
});

for (const width of [1440, 390]) test(`X8 store home starts with tomorrow order action at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/store?fixture=x8-order&view=home");
  const card = page.getByTestId("store-home-order-card");
  await expect(card).toContainText("내일 배송 주문 2품목 합계 23,100원 · 마감 5시간");
  await expect(card.getByRole("link", { name: "이어서 담기" })).toHaveAttribute("href", "/store?view=order#synthetic-s1-order");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test("X8 store home offers ordering when tomorrow is empty", async ({ page }) => {
  await page.goto("/store?fixture=x8-empty&view=home");
  const card = page.getByTestId("store-home-order-card");
  await expect(card).toContainText("아직 주문 없음");
  await expect(card.getByRole("link", { name: "주문하기" })).toHaveAttribute("href", "/store?view=order#synthetic-s1-order");
});

for (const width of [1440, 390]) test(`CX-101 shows the account only in signed-in store views at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await page.goto("/store?fixture=s1-single");
  await expect(page.getByRole("region", { name: "입금 계좌" })).toBeVisible();
  await expect(page.getByText("합성은행 · 123-456-7890 · 합성 유통")).toBeVisible();
  await expect(page.getByRole("button", { name: "계좌번호 복사" })).toBeVisible();
  await page.goto("/store?fixture=s6-history&view=history");
  await expect(page.getByRole("region", { name: "입금 계좌" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
});

test("CX-101 copies only the account number and announces the result", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text: string) => { (window as Window & { copiedAccount?: string }).copiedAccount = text; } }
    });
  });
  await page.goto("/store?fixture=s1-single");
  await page.getByRole("button", { name: "계좌번호 복사" }).click();
  await expect(page.getByRole("status")).toHaveText("계좌번호를 복사했습니다.");
  expect(await page.evaluate(() => (window as Window & { copiedAccount?: string }).copiedAccount)).toBe("123-456-7890");

  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: async () => { throw new Error("clipboard denied"); } }
  }));
  await page.getByRole("button", { name: "계좌번호 복사" }).click();
  await expect(page.getByRole("status")).toHaveText("복사하지 못했습니다. 계좌번호를 직접 선택해 복사해 주세요.");
});

for (const width of [1440]) test(`CX-63 searches prices and handles access at ${width}px`, async ({ page }) => {
  page.setDefaultTimeout(15_000);
  await page.setViewportSize({ width, height: 844 });
  let failQuote = true;
  await page.route("**/api/store/price-search?**", route => {
    const query = new URL(route.request().url()).searchParams;
    const kind = query.get("kind");
    if (kind === "quote" && failQuote) { failQuote = false; return route.fulfill({ status: 503, json: {} }); }
    if (kind === "catalog" && query.get("q") === "권한") return route.fulfill({ status: 404, json: {} });
    const rows = query.get("q") === "없는 품목" ? [] : [{
      id: "synthetic-price", name: kind === "quote" ? "합성 견적 양파" : "합성 양파", spec: "10kg", unit: "박스",
      category: kind === "catalog" ? "농산 > 채소" : undefined, source: kind,
      price: kind === "catalog" ? null : 12000,
      recent: kind === "catalog" ? { date: "2026-11-12", price: 9800 } : null,
    }];
    return route.fulfill({ json: { rows, hasMore: false, supplierName: "합성 공급사", industry: kind === "catalog" ? "식자재" : "", source: kind } });
  });
  await page.goto("/store?fixture=cx63-price-search");
  const search = page.getByRole("region", { name: "품목 단가 확인" });
  await expect(search.getByText("12,000원", { exact: true }).filter({ visible: true })).toBeVisible();
  await search.getByRole("button", { name: "받은 견적서" }).click();
  await expect(search.getByText("단가를 불러오지 못했습니다.")).toBeVisible();
  await search.getByRole("button", { name: "다시 시도" }).click();
  await expect(search.getByText("합성 견적 양파", { exact: true }).filter({ visible: true })).toBeVisible();
  await search.getByRole("button", { name: "전체 상품" }).click();
  await expect(search.getByText(/최근 출고가/).filter({ visible: true })).toBeVisible();
  await expect(search.getByText("합성 공급사 · 식자재 · 전체 상품", { exact: true })).toBeVisible();
  if (width === 390) await expect(search.getByText("채소 · 10kg · 박스", { exact: true }).filter({ visible: true })).toBeVisible();
  else {
    await expect(search.getByRole("columnheader", { name: "분류" })).toBeVisible();
    await expect(search.getByRole("columnheader", { name: "출처" })).toBeVisible();
    await expect(search.getByText("농산 > 채소", { exact: true }).filter({ visible: true })).toBeVisible();
  }
  const input = search.getByRole("searchbox", { name: "품목명 또는 규격 검색" });
  await input.fill("없는 품목");
  await expect(search.getByText("검색 조건에 맞는 품목이 없습니다.")).toBeVisible();
  await input.fill("권한");
  await expect(search.getByText("이 매장의 단가를 볼 수 없습니다.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
});

// CC29-08: keep receipt data while empty/failed photo reads can be retried.
for (const width of [1440, 390]) test(`CC29-08 delivery photo states retry without changing the receipt at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  let result: "photos" | "empty" | "http-error" | "network-error" | "malformed" | "unsafe-url" = "photos";
  let photoReads = 0;
  const photoUrl = "https://synthetic-photo.invalid/delivery.svg";
  await page.route(photoUrl, route => route.fulfill({ contentType: "image/svg+xml", body:
    '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="teal"/></svg>',
  }));
  await page.route("**/api/store/order-delivery-photos?**", route => {
    const request = route.request();
    const query = new URL(request.url()).searchParams;
    expect(request.method()).toBe("GET");
    expect(query.get("companyId")).toBe("00000000-0000-4000-8000-000000000001");
    expect(query.get("storeAccountId")).toBe("20000000-0000-4000-8000-000000000001");
    expect(query.get("orderId")).toBe("synthetic-delivered");
    photoReads++;
    if (result === "network-error") return route.abort("failed");
    if (result === "http-error") return route.fulfill({ status: 503, json: { message: "synthetic-private-storage-error" } });
    if (result === "malformed") return route.fulfill({ json: { photos: null, message: "synthetic-private-storage-error" } });
    if (result === "unsafe-url") return route.fulfill({ json: { photos: [{ id: "unsafe", sortOrder: 1, url: "javascript:void(0)" }] } });
    return route.fulfill({ json: { photos: result === "empty" ? [] : [{ id: "synthetic-photo", sortOrder: 1, url: photoUrl }] } });
  });
  for (const state of ["photos", "empty", "http-error", "network-error", "malformed", "unsafe-url"] as const) {
    result = state;
    const completed = state === "network-error"
      ? page.waitForEvent("requestfailed", request => request.url().includes("/api/store/order-delivery-photos?"))
      : page.waitForResponse(response => response.url().includes("/api/store/order-delivery-photos?"))
        .then(response => response.finished());
    await page.goto("/store?fixture=s6-history&view=history");
    await page.getByText("주문 상세", { exact: true }).click();
    await completed;
    const photos = page.getByRole("region", { name: "배송 사진", exact: true });
    if (state === "photos") {
      await expect(photos).toBeVisible();
      await expect(photos.getByRole("link", { name: "배송 사진 1", exact: true })).toHaveAttribute("href", photoUrl);
      await expect(photos.getByRole("link")).toHaveCount(1);
      await expect.poll(() => photos.locator("img").evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
    } else {
      await expect(photos).toBeVisible();
      if (state === "empty") {
        await expect(photos.getByText("표시할 배송 사진이 없습니다.", { exact: true })).toBeVisible();
        await expect(photos.getByRole("alert")).toHaveCount(0);
      } else {
        await expect(photos.getByRole("alert")).toContainText("배송 사진을 불러오지 못했습니다.");
        await expect(photos.getByText("표시할 배송 사진이 없습니다.", { exact: true })).toHaveCount(0);
      }
      await expect(photos.getByRole("link")).toHaveCount(0);
    }
    await expect(page.getByText("synthetic-private-storage-error")).toHaveCount(0);
    const receipt = page.getByRole("region", { name: "수령 확인", exact: true });
    await expect(receipt).toContainText("전표 합성-명세서-001 · 11,100원");
    await expect(receipt.getByRole("button", { name: "수량 맞음", exact: true })).toBeEnabled();
    await expect(receipt.getByRole("button", { name: "수량 다름", exact: true })).toBeEnabled();
    await expect(page.getByRole("list", { name: "배송 단계" }).locator('[aria-current="step"]')).toContainText("배송 완료");
    await receipt.scrollIntoViewIfNeeded();
    await expect(receipt).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
    await photos.scrollIntoViewIfNeeded();
    await expect(photos).toBeInViewport();
    await page.screenshot({ path: info.outputPath(`cc29-08-photo-${state}-${width}.png`), fullPage: width !== 390 });
    if (state !== "photos") {
      const beforeRetry = photoReads;
      result = "photos";
      await photos.getByRole("button", { name: state === "empty" ? "사진 다시 확인" : "사진 다시 불러오기", exact: true }).click();
      await expect(photos.getByRole("link", { name: "배송 사진 1", exact: true })).toHaveAttribute("href", photoUrl);
      expect(photoReads).toBe(beforeRetry + 1);
      await expect(photos.getByRole("alert")).toHaveCount(0);
      await expect(photos.getByRole("button")).toHaveCount(0);
      await expect(receipt).toContainText("전표 합성-명세서-001 · 11,100원");
    }
  }
});

for (const width of [1440, 390]) test(`CC29-08 receipt actions scroll clear of the store menu at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  await page.route("**/api/store/order-delivery-photos?**", route => route.fulfill({ json: { photos: [] } }));
  await page.goto("/store?fixture=s6-history&view=history");
  await page.getByText("주문 상세", { exact: true }).click();
  const receipt = page.getByRole("region", { name: "수령 확인", exact: true });
  const action = receipt.getByRole("button", { name: "수량 다름", exact: true });
  await action.focus();
  await action.evaluate(element => element.scrollIntoView({ block: "end", behavior: "instant" }));
  await expect(action).toBeInViewport();
  if (width === 390) {
    const menu = page.getByRole("navigation", { name: "매장 메뉴", exact: true });
    await expect(menu).toBeVisible();
    const buttonBox = (await action.boundingBox())!;
    const menuBox = (await menu.boundingBox())!;
    expect(buttonBox.y + buttonBox.height).toBeLessThanOrEqual(menuBox.y);
    expect(buttonBox.height).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: info.outputPath(`cc29-08-receipt-clearance-${width}.png`), fullPage: width !== 390 });
  await action.click();
  await expect(receipt.getByRole("textbox", { name: "수량 차이 내용" })).toBeVisible();
  await expect(receipt.getByRole("button", { name: "사진과 메모 보내기" })).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
});

test("12/28 휴대폰 매장 홈은 품목 단가 목록 없이 주문·단가표만 (390)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/store/price-search?**", route => route.fulfill({ json: { rows: [], hasMore: false, supplierName: "합성 공급사", industry: "", source: "document" } }));
  await page.goto("/store?fixture=cx63-price-search");
  await expect(page.getByRole("region", { name: "품목 단가 확인" })).toBeHidden();
});

for (const width of [390, 1440]) test(`CX-R13 매장 홈에서 즐겨찾기·지난 주문·전체 상품으로 이동 ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  const item = storefront.store.lines[0];
  await page.route("**/api/storefront", (route) => route.fulfill({ json: {
    ...storefront, homeV2: true, catalogPriceVisible: false, orderDetailsEnabled: true,
    store: { ...storefront.store, canOrder: true, deliveryAddress: "합성 배송지", nextDeliveryDate: "2099-01-02",
      policy: { ...storefront.store.policy, weekdays: [0, 1, 2, 3, 4, 5, 6] } },
    preferences: [{ productId: item.productId, isFavorite: true, isHidden: false }],
    orders: [{ id: "synthetic-open", status: "received", deliveryDate: "2099-01-02", knownTotal: 2000,
      submittedAt: "2099-01-01T00:00:00Z", revision: 1, marketPricePending: false,
      lines: [{ id: "synthetic-line", product_id: item.productId, product_name: item.name,
        sales_unit: item.unit, quantity: 2, specification: item.spec, unit_price: null, total_amount: null }] }]
  } }));
  // PC 사이드바가 ?view=home으로 이동하므로 최초 홈은 기본 경로로 연다.
  await page.goto("/store#synthetic-home-r13");
  const home = page.getByTestId("store-home-v2");
  const primary = home.getByRole("button", { name: "즐겨찾기로 주문 (1)" });
  await expect(primary).toBeInViewport();
  await expect(home.getByTestId("store-home-delivery-strip")).toBeVisible();
  await expect(home.getByTestId("store-home-open-order")).toContainText(item.name);
  await expect(home.getByRole("region", { name: "결제 안내" })).toContainText("후결제");
  await expect(home).not.toContainText("2,000원");
  for (const button of await home.getByRole("button").all()) {
    expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await info.attach(`store-home-${width}`, { body: await page.screenshot(), contentType: "image/png" });
  await primary.click();
  await expect(page.getByText(item.name, { exact: true }).first()).toBeVisible();
  await storeTab(page, "홈").click();
  await home.getByRole("button", { name: /지난 주문/ }).click();
  await expect(page.getByTestId("store-history-v2-row").first()).toBeVisible();
  await storeTab(page, "홈").click();
  await home.getByRole("button", { name: /전체 상품 보기/ }).click();
  await expect(page.getByText(item.name, { exact: true }).first()).toBeVisible();
});

for (const width of [390, 1440]) test(`OPS-43 선택한 과거 주문을 확인한 후에만 다시 담기 ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const target = "synthetic-payment-confirmed";
  const writes: string[] = [];
  await page.route("**/api/storefront", route => {
    const body = route.request().postDataJSON();
    if (body.action || body.lines) {
      writes.push("unexpected");
      return route.abort();
    }
    return route.fulfill({ json: {
      ...storefront, homeV2: width === 390,
      store: { ...storefront.store, lines: [{ ...storefront.store.lines[0], key: "product:" }], canOrder: true, policy: { ...storefront.store.policy, weekdays: [0, 1, 2, 3, 4, 5, 6] } },
      orders: ["synthetic-payment-pending", target].map((id, index) => ({
        id, status: "delivered", deliveryDate: "2099-01-01", submittedAt: "2098-12-31T00:00:00Z",
        revision: 1, knownTotal: null, requestMemo: "", marketPricePending: false,
        lines: [{ product_id: "product", promotion_id: null, product_name: "합성 미림", quantity: index + 1, unit_price: null, total_amount: null }],
      })),
    } });
  });
  await page.goto("/store?fixture=s23-payment&view=history");
  const row = page.locator(`[data-store-order-id="${target}"]`);
  await row.getByRole("button", { name: "다시 담기" }).click();
  const review = page.getByRole("region", { name: "선택한 주문 다시 담기" });
  await expect(review).toContainText("합성 미림 2");
  expect(page.url()).not.toContain(target);
  await review.getByRole("button", { name: "선택한 품목 다시 담기" }).click();
  if (width === 390) {
    await expect(page.getByRole("button", { name: "합성 미림 1통 담기 (지금 2)", exact: true })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "장바구니" })).toContainText("합성 미림 · 2통");
  } else {
    await page.getByRole("button", { name: "격자형", exact: true }).click();
    await expect(page.getByLabel("합성 미림 수량", { exact: true })).toHaveValue("2");
  }
  expect(writes).toEqual([]);
});

for (const width of [390, 1440]) test(`S13 같은 이름 매장을 유통사로 구분 ${width}`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/store?fixture=s1-multi&view=history&sameName=1");
  const picker = page.locator("header:visible").getByRole("button", { name: /매장 고르기:/ });
  await picker.click();
  const second = page.getByRole("link", { name: /합성 가 매장.*합성 나 유통/ });
  await expect(second).toBeVisible();
  await page.screenshot({ path: info.outputPath(`same-name-${width}.png`) });
  await second.click();
  await expect(page.getByRole("listitem").filter({ has: page.locator('[data-order-status="submitted"]') })).toContainText("22,200원");
  await picker.click();
  await expect(page.getByRole("link", { name: /합성 나 유통/ })).toHaveAttribute("aria-current", "true");
});

for (const width of [390, 1440]) test(`S16 주문 품목 탭 전환과 격자 복귀 ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.route("**/api/storefront", route => route.fulfill({ json: {
    ...storefront, homeV2: true, mobileOrderPages: true, firstOrderV2Enabled: true,
    recipesEnabled: true, bundlesEnabled: true, store: { ...storefront.store, canOrder: true }
  } }));
  await page.goto("/store?view=order#synthetic-order-tabs");
  const tabs = page.getByRole("tablist", { name: "주문 품목 고르기" });
  await expect(tabs.getByRole("tab")).toHaveCount(3);
  for (const label of ["레시피", "내 묶음", "카테고리"]) {
    const tab = tabs.getByRole("tab", { name: label, exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await expect(tabs.getByRole("tab", { selected: true })).toHaveCount(1);
  }
  const product = storefront.store.lines[0].name;
  if (width === 390) {
    const picker = page.getByRole("region", { name: "첫 주문 품목 고르기" });
    await expect(picker.getByRole("button", { name: product + " 더하기", exact: true })).toBeVisible();
    await expect(picker.getByRole("listitem").filter({ hasText: product })).toHaveCount(1);
  } else {
    await expect(page.getByText(product, { exact: true }).first()).toBeVisible();
  }
  expect(await tabs.evaluate(el => new Set(Array.from(el.children, child => child.getBoundingClientRect().top)).size)).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
});
