import { monthDayLabel, weekdayLabel } from "../../domains/order/order-rules";
import { expect, test } from "@playwright/test";

test("CC29-06 active members share cart changes and resolve conflicts", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-12-02T09:03:00+09:00"));
  const payload = {
    mobileOrderPages: true, mobileShellV2: true, sharedCartEnabled: true,
    store: {
      title: "합성 공용 장바구니", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "서울 합성로 1",
      version: 1, validUntil: "2099-12-31", priceAvailable: true, canOrder: true, nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05",
      deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] }, notice: "", marketPriceNotice: "",
      policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "23:59", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 },
      lines: [{ key: "product:", productId: "product", promotionId: null, name: "합성 양파", category: "농산", brand: "", spec: "10kg", unit: "망", badge: "", taxType: "exempt", unitPrice: 12000, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null }],
    },
    deliveryEdit: { companyId: "company", storeAccountId: "store" }, orders: [], preferences: [], historyPage: 1, historyHasMore: false,
  };
  await page.route("**/api/storefront", route => route.fulfill({ json: payload }));
  let writes = 0;
  await page.route("**/api/storefront/cart", async route => {
    if (route.request().method() === "POST") return route.fulfill({ json: { lines: [{ productId: "product", promotionId: null, quantity: 2, updatedAt: "2026-12-02T00:00:00Z", updatedByName: "김점주" }] } });
    writes++;
    return route.fulfill({ json: { conflict: true, quantity: 4, updatedAt: "2026-12-02T00:02:00Z", updatedByName: "이직원" } });
  });

  await page.goto("/store#synthetic-shared-cart");
  await page.getByRole("button", { name: "주문하기", exact: true }).click();
  await page.getByRole("button", { name: "장바구니", exact: true }).click();
  const cart = page.getByRole("dialog", { name: "장바구니" });
  await expect(cart).toContainText("합성 양파");
  await expect(cart).toContainText("김점주 · 3분 전");
  await cart.getByRole("button", { name: "합성 양파 수량 늘리기" }).click();
  const conflict = page.getByRole("dialog", { name: "장바구니 변경 확인" });
  await expect(conflict).toContainText("이직원 · 1분 전 · 현재 4");
  await conflict.getByRole("button", { name: "현재 수량 사용" }).click();
  await expect(page.getByRole("dialog", { name: "장바구니", exact: true })).toContainText("48,000원");
  expect(writes).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
});
import { storeTab } from "./store-tab";
import { documentDisplayPrice, lineFromCatalog, type DocumentContent } from "../../domains/pricing/document";
import { publicDocumentOutput } from "../../domains/pricing/document-share";

for (const width of [1440, 390]) for (const role of ["owner", "manager", "staff"] as const) for (const kind of ["sheet", "quote"] as const) test(`shared ${kind} document to ${role} first order history at ${width}px`, async ({ page, context }, info) => {
  page.setDefaultTimeout(15_000);
  await page.setViewportSize({ width, height: 900 });
  const companyId = "00000000-0000-4000-8000-000000000001", accountId = "30000000-0000-4000-8000-000000000001";
  const productId = "50000000-0000-4000-8000-000000000001", deliveryDate = "2099-01-05";
  const author = { owner: "합성 점주 · 점주", manager: "합성 관리자 · 관리자", staff: "합성 직원 · 직원" }[role];
  const taxType = kind === "quote" ? "taxable" : "exempt";
  const unitPrice = documentDisplayPrice(1000, taxType, true);
  const content: DocumentContent = { kind, title: "합성 연결 문서", companyName: "합성 유통", contact: "", recipient: "", footer: "", validUntil: "2099-12-31", theme: "blue", layout: "table", showPrice: true, showBrand: true, showSpec: true,
    display: { columns: 1, promoLayout: "table", info: [], productWidth: 65, priceIncludesTax: true },
    lines: [lineFromCatalog({ id: productId, name: "합성 품목", displayName: "합성 품목", brand: "", spec: "1kg", unit: "봉", price: 1000, taxType })] };
  const document = publicDocumentOutput({ id: "version", documentId: "document", version: 1, revision: 1, publishedAt: "2026-11-08T00:00:00Z", content, unavailablePromotions: [] });
  const metrics = { scope: "synthetic-ui-mocked-api-and-oauth", width, role, kind, publicLinkMs: 0, productDisplayMs: 0, searchMs: 0, quantityTotalMs: 0, loginMs: 0 };
  let signedIn = false, revoked = false, accepted = 0, orderAttempts = 0, costRequests = 0, lostResponse = false;
  let deliveryConfigured = false, failDeliveryRefresh = true;
  const orderSnapshot = { id: "synthetic-order", deliveryDate, status: "submitted", knownTotal: unitPrice, requestMemo: "", marketPricePending: false,
    submittedAt: "2026-11-08T00:00:00Z", revision: 1, authorLabel: author,
    lines: [{ product_id: productId, promotion_id: null, product_name: content.lines[0].displayName, quantity: 1,
      sales_unit: content.lines[0].unit, specification: content.lines[0].spec, tax_type: taxType, unit_price: unitPrice, total_amount: unitPrice }] };
  const saved = new Map<string, typeof orderSnapshot>();
  const requests: Record<string, unknown>[] = [];
  let releaseOrderResponse = () => {};
  await page.route("**/api/pricing-documents/public", route => route.fulfill({ json: { document, expiresAt: "2099-01-01T00:00:00Z", acceptanceAvailable: true } }));
  await page.route("**/api/pricing-document-acceptance", route => {
    const input = route.request().postDataJSON();
    expect(Object.keys(input).sort()).toEqual(["idempotencyKey", "shareToken"]);
    expect(input.shareToken).toBe("synthetic-document-token"); accepted++;
    return route.fulfill({ json: { documentVersionId: "version", kind, needsReview: false, orderEnabled: true, storefrontToken: "synthetic-order-token" } });
  });
  // The OAuth boundary is synthetic. No provider request or real session is created.
  await context.route("**/api/auth/kakao/start?**", route => {
    const url = new URL(route.request().url());
    expect(Object.fromEntries(url.searchParams)).toEqual({ store: "1", companyId, storeAccountId: accountId });
    expect(url.toString()).not.toMatch(/synthetic-order-token|synthetic-document-token/);
    signedIn = true;
    return route.fulfill({ contentType: "text/html; charset=utf-8", body: "<main>합성 카카오 인증 완료</main>" });
  });
  await context.route("**/api/store/costs**", route => { costRequests++; return route.abort(); });
  await page.route("**/api/storefront", async route => {
    const input = route.request().postDataJSON(); expect(input.token).toBe("synthetic-order-token");
    if (route.request().method() === "PUT") {
      orderAttempts++; requests.push(input);
      expect(input).not.toHaveProperty("memberId"); expect(input).not.toHaveProperty("authUserId"); expect(input).not.toHaveProperty("storeAccountId");
      expect(input.lines).toEqual([{ productId, promotionId: null, quantity: 1 }]);
      expect(input.deliveryDate).toBe(deliveryDate); expect(input.memo).toBe("");
      if (!signedIn) return route.fulfill({ status: 403, json: { message: "매장 구성원으로 로그인한 뒤 다시 주문해 주세요." } });
      if (revoked) return route.fulfill({ status: 403, json: { message: "매장 구성원 권한이 변경되었습니다. 다시 로그인해 주세요." } });
      expect(typeof input.idempotencyKey).toBe("string");
      if (!saved.has(input.idempotencyKey)) saved.set(input.idempotencyKey, structuredClone(orderSnapshot));
      if (!lostResponse) {
        lostResponse = true;
        await new Promise<void>(resolve => { releaseOrderResponse = resolve; });
        return route.fulfill({ status: 503, json: { message: "합성 주문 저장 후 응답 유실. 같은 요청으로 다시 시도해 주세요." } });
      }
      return route.fulfill({ json: { id: saved.get(input.idempotencyKey)!.id } });
    }
    expect(route.request().method()).toBe("POST");
    if (deliveryConfigured && failDeliveryRefresh) {
      failDeliveryRefresh = false;
      return route.fulfill({ status: 503, json: { message: "합성 배송 설정 확인 실패. 다시 확인해 주세요." } });
    }
    return route.fulfill({ json: { store: { title: "합성 매장 주문", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "합성 주소", version: 1, validUntil: "2099-12-31", priceAvailable: true, canOrder: deliveryConfigured, deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0,1,2,3,4,5,6] }, nextDeliveryDate: deliveryConfigured ? deliveryDate : null, selectedDeliveryDate: deliveryDate, notice: "", marketPriceNotice: "",
      policy: { weekdays: deliveryConfigured ? [0,1,2,3,4,5,6] : [], holidays: [], cutoffDaysBefore: 0, cutoffTime: "22:00", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 },
      lines: [{ key: `${productId}:`, productId, promotionId: null, name: "합성 품목", category: "농산", brand: "", spec: "1kg", unit: "봉", badge: "", taxType, unitPrice, priceIncludesTax: true, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null }] },
      ...(!signedIn || revoked ? { memberLogin: { enabled: true, companyId, storeAccountId: accountId } } : {}),
      orders: Array.from(saved.values()), preferences: [], historyPage: 1, historyHasMore: false } });
  });
  const publicLinkStarted = performance.now();
  await page.goto("/pricing-document#synthetic-document-token");
  await expect(page.getByRole("checkbox")).toBeVisible(); expect(accepted).toBe(0);
  metrics.publicLinkMs = Math.round(performance.now() - publicLinkStarted);
  await page.getByRole("checkbox").check(); await page.getByRole("button", { name: "문서 수락 요청", exact: true }).click();
  await page.getByRole("link", { name: "주문 화면 열기", exact: true }).click();
  await expect(page).toHaveURL(/\/store#synthetic-order-token$/); expect(orderAttempts).toBe(0);
  await storeTab(page, "내역").click();
  await expect(page.getByText("아직 주문이 없습니다.", { exact: true })).toBeVisible();
  expect(saved.size).toBe(0);
  // Even server-rendered cost privileges must stay isolated from a bearer order link.
  await page.goto(`/store?fixture=store-cost-${role}#synthetic-order-token`);
  await expect(page.getByRole("button", { name: "원가관리", exact: true })).toHaveCount(0);
  const productStarted = performance.now();
  await page.getByRole("button", { name: "주문하기", exact: true }).click();
  if (width === 1440) await page.getByRole("button", { name: "격자형", exact: true }).click();
  const increase = page.getByRole("button", { name: "합성 품목 수량 늘리기", exact: true });
  await expect(increase).toBeVisible();
  metrics.productDisplayMs = Math.round(performance.now() - productStarted);
  const quantityStarted = performance.now();
  await increase.click();
  await expect(page.getByLabel("합성 품목 수량", { exact: true })).toHaveValue("1");
  await expect(page.getByText(`확정된 품목 합계 ${unitPrice.toLocaleString("ko-KR")}원`, { exact: true })).toBeVisible();
  metrics.quantityTotalMs = Math.round(performance.now() - quantityStarted);
  const deliveryGuide = page.getByRole("region", { name: "배송 요일 설정 안내", exact: true });
  await expect(deliveryGuide).toContainText("배송 권역의 가능 요일이 설정되지 않았습니다.");
  const refreshDelivery = page.getByRole("button", { name: "배송 설정 다시 확인", exact: true });
  expect((await refreshDelivery.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(page.getByRole("button", { name: "후결제로 주문 신청", exact: true })).toBeDisabled();
  expect(orderAttempts).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(deliveryGuide).toBeInViewport();
  await page.screenshot({ path: info.outputPath(`delivery-settings-${kind}-${role}-${width}.png`), fullPage: true });
  deliveryConfigured = true;
  await refreshDelivery.click();
  await expect(page.getByText("합성 배송 설정 확인 실패. 다시 확인해 주세요.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "후결제로 주문 신청", exact: true })).toBeDisabled();
  await refreshDelivery.click();
  await expect(refreshDelivery).toHaveCount(0);
  await expect(page.getByTestId("delivery-date")).toHaveText(`${monthDayLabel(deliveryDate)}(${weekdayLabel(deliveryDate)})`);
  await expect(page.getByLabel("합성 품목 수량", { exact: true })).toHaveValue("1");
  expect(orderAttempts).toBe(0);
  await page.getByRole("button", { name: "후결제로 주문 신청", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "매장 구성원으로 로그인" })).toBeVisible();
  const loginStarted = performance.now();
  const popupPromise = context.waitForEvent("page");
  await page.getByRole("button", { name: "카카오톡으로 로그인하기", exact: true }).click();
  const popup = await popupPromise;
  await expect(popup.getByText("합성 카카오 인증 완료")).toBeVisible(); await popup.close();
  await expect(page).toHaveURL(new RegExp(`/store\\?fixture=store-cost-${role}#synthetic-order-token$`));
  await page.getByRole("button", { name: "로그인 상태 다시 확인", exact: true }).click();
  await expect(page.getByRole("button", { name: "카카오톡으로 로그인하기", exact: true })).toHaveCount(0);
  metrics.loginMs = Math.round(performance.now() - loginStarted);
  const categories = page.getByRole("group", { name: "품목 대분류", exact: true });
  await categories.getByRole("button", { name: "농산", exact: true }).click();
  await expect(categories.getByRole("button", { name: "농산", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(increase).toBeVisible();
  const search = page.getByLabel("상품 검색", { exact: true });
  await search.fill("존재하지않는합성품목");
  await expect(increase).toHaveCount(0);
  const searchStarted = performance.now();
  await search.fill("합성 품목");
  await expect(increase).toBeVisible();
  metrics.searchMs = Math.round(performance.now() - searchStarted);

  await expect(page.getByLabel("합성 품목 수량", { exact: true })).toHaveValue("1");
  await expect(page.getByText(`확정된 품목 합계 ${unitPrice.toLocaleString("ko-KR")}원`, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "후결제로 주문 신청", exact: true }).click();
  await expect(page.getByRole("button", { name: "저장 중", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "합성 품목 수량 늘리기", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "합성 품목 수량 줄이기", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "배송일 변경", exact: true })).toBeDisabled();
  await expect(page.getByLabel("배송 요청사항", { exact: true })).toBeDisabled();
  await expect.poll(() => saved.size).toBe(1);
  releaseOrderResponse();
  await expect(page.getByRole("status").filter({ hasText: "합성 주문 저장 후 응답 유실" })).toBeVisible();
  await expect(page.getByRole("button", { name: "합성 품목 수량 늘리기", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "배송일 변경", exact: true })).toBeEnabled();
  await expect(page.getByLabel("배송 요청사항", { exact: true })).toBeEnabled();
  expect(saved.size).toBe(1);
  await page.getByRole("button", { name: "후결제로 주문 신청", exact: true }).click();
  await expect(page.getByRole("heading", { name: "주문 내역", exact: true })).toBeVisible();
  await expect(page.getByText(`작성자: ${author}`, { exact: true })).toBeVisible();
  expect(accepted).toBe(1); expect(orderAttempts).toBe(3); expect(saved.size).toBe(1);
  expect(requests[0]).toEqual(requests[1]); expect(requests[1]).toEqual(requests[2]);
  await expect(page.locator("tr[data-store-order-id]")).toHaveCount(1);
  const history = page.locator("tr[data-store-order-id]").first();
  const historyDetail = page.getByLabel("주문 상세 synthetic-order", { exact: true });
  await expect(history.getByText("1개 품목", { exact: true })).toBeVisible();
  await expect(historyDetail.getByText("합성 품목", { exact: false })).toBeHidden();
  await historyDetail.locator(":scope > summary").click();
  const historyLine = historyDetail
    .getByRole(width === 390 ? "listitem" : "row")
    .filter({ hasText: "합성 품목" });
  await expect(historyLine).toContainText("1kg");
  await expect(historyLine).toContainText("1봉");
  await expect(historyLine).toContainText(taxType === "exempt" ? "면세" : "과세");
  await expect(historyLine).toContainText(`${unitPrice.toLocaleString("ko-KR")}원`);
  expect(document.lines[0].price).toBe(unitPrice);
  expect(Array.from(saved.values())[0]).toEqual(orderSnapshot);
  await page.screenshot({ path: info.outputPath(`first-order-history-${kind}-${role}-${width}.png`), fullPage: true });
  await page.getByRole("button", { name: "다시 담기", exact: true }).click();
  await expect(page.getByLabel("합성 품목 수량", { exact: true })).toHaveValue("1");
  revoked = true;
  await page.getByRole("button", { name: "후결제로 주문 신청", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "구성원 권한이 변경" })).toBeVisible();
  const recheckMember = page.getByRole("button", { name: "로그인 상태 다시 확인", exact: true });
  expect((await recheckMember.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await recheckMember.click();
  await expect(page.getByRole("button", { name: "카카오톡으로 로그인하기", exact: true })).toBeVisible();
  expect(saved.size).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
  await page.screenshot({ path: info.outputPath(`member-journey-${kind}-${role}-${width}.png`), fullPage: true });
  await storeTab(page, "데이터").click();
  await expect(page.getByText("현재 주문 링크에서는 원가 자료를 제공하지 않습니다.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "원가관리", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "엑셀 원가 업로드", exact: true })).toHaveCount(0);
  expect(costRequests).toBe(0);
  console.log("FIRST_ORDER_METRICS " + JSON.stringify(metrics));
  await info.attach("first-order-metrics.json", { body: JSON.stringify(metrics), contentType: "application/json" });
});

test("CX-47 mobile order shows the shared cart sheet and preserves quantity", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/storefront", route => {
    expect(route.request().method()).toBe("POST");
    return route.fulfill({ json: {
      mobileCommon: true, orders: [], preferences: [], historyPage: 1, historyHasMore: false,
      store: {
        title: "합성 주문", companyName: "합성 유통", customerName: "합성 매장",
        priceAvailable: true, canOrder: true, nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05",
        policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "22:00", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 },
        lines: [{ key: "synthetic:", productId: "synthetic", promotionId: null, name: "합성 양파", category: "농산", brand: "", spec: "1kg", unit: "봉", badge: "", taxType: "exempt", unitPrice: 1200, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null }],
      },
    } });
  });
  await page.goto("/store?view=order#synthetic-cx47");
  await expect(page.getByRole("navigation", { name: "매장 메뉴" })).toHaveCount(0);
  await page.getByRole("button", { name: "합성 양파 수량 늘리기" }).click();
  const open = page.getByRole("button", { name: "장바구니 확인 · 1개 품목" });
  await open.click();
  const sheet = page.getByRole("dialog", { name: "장바구니" });
  await expect(sheet.getByText("합성 양파 · 1봉")).toBeVisible();
  await expect(sheet.getByText("1,200원", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("CX-47-cart-390.png") });
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(open).toBeFocused();
  await open.click();
  await expect(sheet.getByText("합성 양파 · 1봉")).toBeVisible();
});
// CX-145: 받은 단가표(문서 링크)가 없어도 전체 상품(catalog) 링크로 모바일 주문 1건이 끝난다.
test("CX-145 mobile order tab orders from the catalog link without a document link", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const productId = "50000000-0000-4000-8000-000000000145";
  const saved: Array<Record<string, unknown>> = [];
  const order = { id: "synthetic-order", deliveryDate: "2099-01-05", status: "submitted", knownTotal: 1200, requestMemo: "", marketPricePending: false,
    submittedAt: "2026-11-25T00:00:00Z", revision: 1, authorLabel: "합성 점주 · 점주",
    lines: [{ product_id: productId, promotion_id: null, product_name: "합성 양파", quantity: 1, sales_unit: "봉", specification: "1kg", tax_type: "exempt", unit_price: 1200, total_amount: 1200 }] };
  await page.route("**/api/storefront", route => {
    const input = route.request().postDataJSON(); expect(input.token).toBe("synthetic-catalog");
    if (route.request().method() === "PUT") {
      saved.push(input);
      expect(input.lines).toEqual([{ productId, promotionId: null, quantity: 1 }]);
      return route.fulfill({ json: { id: order.id } });
    }
    return route.fulfill({ json: { store: { title: "전체 상품", companyName: "합성 유통", customerName: "합성 가 매장", deliveryAddress: "합성 주소", version: 1, validUntil: "2099-12-31", priceAvailable: true, canOrder: true,
      deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] }, nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05", notice: "", marketPriceNotice: "",
      policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "22:00", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 },
      lines: [{ key: `${productId}:`, productId, promotionId: null, name: "합성 양파", category: "농산", brand: "", spec: "1kg", unit: "봉", badge: "", taxType: "exempt", unitPrice: 1200, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null }] },
      orders: saved.length ? [order] : [], preferences: [], historyPage: 1, historyHasMore: false } });
  });
  await page.goto("/store?fixture=cx145-catalog-only&view=order");
  await expect(page.getByText("아직 주문 가능한 단가표가 없습니다.")).toHaveCount(0);
  // 12/31: 주문할 곳이 전체 상품 하나면 고르는 카드 없이 바로 주문 화면.
  await expect(page).toHaveURL(/\/store\?view=order#synthetic-catalog$/);
  await page.getByRole("button", { name: "합성 양파 수량 늘리기" }).click();
  await page.getByRole("button", { name: "후결제로 주문 신청", exact: true }).click();
  await expect(page.getByRole("heading", { name: "주문 내역", exact: true })).toBeVisible();
  expect(saved).toHaveLength(1);
});

// CX-149: 매장 홈(모바일 390) = 받은 단가표 품목 목록 하나 + 담기. 하단 "MAJU 매장" 카드·문서 2열 화면 없이 주문 1건까지.
test("CX-149 mobile home lists received-price-sheet items and orders one", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const eggId = "50000000-0000-4000-8000-000000000149";
  const catalogBodies: Array<Record<string, unknown>> = [];
  const saved: Array<Record<string, unknown>> = [];
  const order = { id: "synthetic-order", deliveryDate: "2099-01-05", status: "submitted", knownTotal: 5500, requestMemo: "", marketPricePending: false,
    submittedAt: "2026-11-26T00:00:00Z", revision: 1, authorLabel: "합성 점주 · 점주",
    lines: [{ product_id: eggId, promotion_id: null, product_name: "합성 계란", quantity: 1, sales_unit: "판", specification: "", tax_type: "exempt", unit_price: 5500, total_amount: 5500 }] };
  await page.route("**/api/storefront/catalog", route => {
    const input = route.request().postDataJSON(); catalogBodies.push(input);
    expect(input.token).toBe("synthetic-catalog");
    return route.fulfill({ json: { page: 1, hasMore: false, marketPriceNotice: "", lines: [
      { productId: eggId, name: "합성 계란", category: "농산", brand: "", spec: "", unit: "판", isMarket: false, taxType: "exempt", price: 5500, todayBasePrice: null, lastDispatch: null, badge: "행사", endsOn: "2099-01-05" }] } });
  });
  await page.route("**/api/storefront", route => {
    const input = route.request().postDataJSON(); expect(input.token).toBe("synthetic-catalog");
    if (route.request().method() === "PUT") { saved.push(input); expect(input.lines).toEqual([{ productId: eggId, promotionId: null, quantity: 1 }]); return route.fulfill({ json: { id: order.id } }); }
    return route.fulfill({ json: { store: { source: "catalog", title: "전체 상품", companyName: "합성 유통", customerName: "합성 가 매장", deliveryAddress: "합성 주소", version: 0, validUntil: "2099-12-31", priceAvailable: true, canOrder: true,
      deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] }, nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05", notice: "", marketPriceNotice: "",
      policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "22:00", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 }, lines: [] },
      orders: saved.length ? [order] : [], preferences: [], historyPage: 1, historyHasMore: false } });
  });
  await page.goto("/store?fixture=cx149-received-home");
  await expect(page).toHaveURL(/\/store\?fixture=cx149-received-home$/);
  await expect(page.getByTestId("store-latest-price-sheet")).toHaveCount(0);
  const homeOrder = page.getByTestId("store-home-order-card").getByRole("link", { name: "주문하기", exact: true });
  await expect(homeOrder).toHaveAttribute("href", "/store?view=order#synthetic-catalog");
  await homeOrder.click();
  await expect(page).toHaveURL(/\/store\?view=order#synthetic-catalog$/);
  await expect(page.getByRole("heading", { name: "받은 단가표", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /· 주문하기$|^이번 달.*주문하기$/ })).toHaveCount(0);
  await expect(page.getByText("합성 계란").first()).toBeVisible();
  await expect(page.getByText("행사 ~01/05").first()).toBeVisible();
  expect(catalogBodies.length).toBeGreaterThan(0);
  if (catalogBodies.at(-1)?.received === true) {
    await page.getByRole("button", { name: "전체 상품", exact: true }).click();
  }
  await expect.poll(() => catalogBodies.at(-1)?.received).toBeUndefined();
  await expect(page.getByText("합성 계란", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/5,500원/).first()).toBeVisible();
  await page.goto("/store?fixture=cx149-received-home&view=home");
  await expect(page).toHaveURL(/\/store\?fixture=cx149-received-home&view=home$/);
  await expect(page.getByRole("heading", { name: "받은 단가표", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "받은 단가표", exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByText("합성 계란").first()).toBeVisible();
  await page.getByRole("button", { name: "합성 계란 수량 늘리기" }).click();
  await page.getByRole("button", { name: "후결제로 주문 신청", exact: true }).click();
  await expect(page.getByRole("heading", { name: "주문 내역", exact: true })).toBeVisible();
  expect(saved).toHaveLength(1);
});
