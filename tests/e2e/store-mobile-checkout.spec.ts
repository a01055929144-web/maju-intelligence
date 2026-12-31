import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { toPublicStorefront } from "../../lib/pricing/storefront-public";
import { publicDocumentOutput } from "../../domains/pricing/document-share";
import { lineFromCatalog, type DocumentContent } from "../../domains/pricing/document";
import type { CatalogLine } from "../../domains/pricing/storefront-catalog";
import { monthDayLabel, weekdayLabel } from "../../domains/order/order-rules";

const productId = "50000000-0000-4000-8000-000000001757";
const orderToken = productId + "." + "a".repeat(32) + "." + "b".repeat(64);
const loginAccess = { enabled: true, companyId: "00000000-0000-4000-8000-000000000001", storeAccountId: "20000000-0000-4000-8000-000000000001" };

async function expectSupplierOrder(page: Page, store: { customerName: string; deliveryAddress: string }, order: {
  id: string; deliveryDate: string; status: string; knownTotal: number; requestMemo: string; submittedAt: string; revision: number;
  lines: Array<{ product_name: string; quantity: number; sales_unit: string; unit_price: number; total_amount: number }>;
}) {
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  let reads = 0, writes = 0;
  // Reuse the accepted synthetic order; this verifies UI projection, not DB persistence.
  await page.route("**/api/orders*", route => {
    if (route.request().method() !== "GET") { writes++; return route.abort(); }
    expect(new URL(route.request().url()).searchParams.get("companyId")).toBe(loginAccess.companyId);
    reads++;
    return route.fulfill({ json: { hasMore: false, statusCounts: { submitted: 1 }, items: [{
      ...order, storeAccountId: loginAccess.storeAccountId, customerName: store.customerName, deliveryAddress: store.deliveryAddress,
      orderedBy: "합성 점주", updatedAt: order.submittedAt, hasMarketPrice: false, supplyAmount: order.knownTotal, taxAmount: 0,
      loadingPosition: "합성 적재 위치", recipientPhoneLast4: "0000", deliveryPasswordSet: false,
      lines: order.lines.map(line => ({ name: line.product_name, spec: "", unit: line.sales_unit, quantity: line.quantity,
        unitPrice: line.unit_price, supply: line.total_amount, tax: 0, total: line.total_amount, promotion: false })),
    }] } });
  });
  await page.goto(`/orders?companyId=${loginAccess.companyId}`);
  const entry = page.getByRole("button", { name: store.customerName });
  await expect(entry).toHaveCount(1);
  await entry.click({ timeout: 10000 });
  const detail = page.getByRole("dialog", { name: `${store.customerName} 주문 상세`, exact: true });
  await expect(detail).toBeVisible();
  await expect(detail.getByText(order.id, { exact: true })).toHaveCount(0);
  await expect(detail).toContainText(order.deliveryDate);
  for (const line of order.lines) {
    const lineSurface = page.viewportSize()!.width === 390
      ? detail.getByRole("list", { name: "주문 품목" }).getByRole("listitem")
      : detail.getByRole("row");
    const row = lineSurface.filter({ hasText: line.product_name });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(`${line.quantity}${line.sales_unit}`);
    await expect(row).toContainText(`${line.total_amount.toLocaleString("ko-KR")}원`);
  }
  await expect(detail).toContainText(`${order.knownTotal.toLocaleString("ko-KR")}원`);
  expect(reads).toBeGreaterThan(0);
  expect(writes).toBe(0);
}

async function openOrderBoard(page: Page) {
  const toggle = page.getByRole("button", { name: "주문판", exact: true });
  await expect(toggle).toBeVisible();
  if (await toggle.getAttribute("aria-pressed") !== "true") await toggle.click();
}

test("fixed board keeps two branch orders separate and restores a failed save", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const ids = ["synthetic-onion", "synthetic-carrot", "synthetic-potato"];
  const names = ["합성 양파", "합성 당근", "합성 감자"];
  const branchTokens = ["synthetic-board-branch-a", "synthetic-board-branch-b"];
  const orders = [[...ids], [ids[2], ids[0], ids[1]]];
  const saves: Array<{ token: string; productIds: string[] }> = [];
  let orderWrites = 0;
  await page.route("**/api/storefront", route => {
    if (route.request().method() !== "POST") { orderWrites++; return route.abort(); }
    const branch = branchTokens.indexOf(route.request().postDataJSON().token);
    expect(branch).toBeGreaterThanOrEqual(0);
    return route.fulfill({ json: {
      mobileOrderPages: true, mobileShellV2: true, fixedOrderBoardEnabled: true,
      store: { source: "document", title: "합성 발주판", companyName: "합성 유통", customerName: `합성 지점 ${branch + 1}`, deliveryAddress: "합성 배송지",
        version: 1, validUntil: "2099-12-31", priceAvailable: true, canOrder: true,
        nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05", notice: "", marketPriceNotice: "",
        policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "23:59", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 },
        lines: ids.map((id, index) => ({ key: id + ":", productId: id, promotionId: null, name: names[index], category: "농산", brand: "", spec: "1kg", unit: "봉", badge: "",
          taxType: "exempt", unitPrice: 1000, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null })) },
      preferences: orders[branch].map((productId, sortOrder) => ({ productId, sortOrder, isFavorite: false, isHidden: false })),
      orders: [], historyPage: 1, historyHasMore: false,
    } });
  });
  await page.route("**/api/storefront/fixed-board", async route => {
    expect(route.request().method()).toBe("POST");
    const input = route.request().postDataJSON() as { token: string; productIds: string[] };
    saves.push(input);
    if (input.token === branchTokens[1]) return route.fulfill({ status: 500, json: { message: "합성 발주판 저장 실패" } });
    expect(input.token).toBe(branchTokens[0]);
    orders[0] = input.productIds;
    return route.fulfill({ json: { productIds: input.productIds } });
  });
  const board = page.getByRole("region", { name: "주문판 품목 순서", exact: true });
  const rows = board.getByRole("listitem").locator("strong");
  await page.goto(`/store?view=order#${branchTokens[0]}`);
  await openOrderBoard(page);
  await expect(rows).toHaveText(["1. 합성 양파", "2. 합성 당근", "3. 합성 감자"]);
  await board.getByRole("button", { name: "합성 양파 아래로", exact: true }).click();
  await expect.poll(() => saves.length).toBe(1);
  expect(saves[0]).toEqual({ token: branchTokens[0], productIds: [ids[1], ids[0], ids[2]] });
  await expect(rows).toHaveText(["1. 합성 당근", "2. 합성 양파", "3. 합성 감자"]);
  await page.goto(`/store?view=order#${branchTokens[1]}`);
  await openOrderBoard(page);
  await expect(rows).toHaveText(["1. 합성 감자", "2. 합성 양파", "3. 합성 당근"]);
  await board.getByRole("button", { name: "합성 감자 아래로", exact: true }).click();
  await expect(page.getByText("합성 발주판 저장 실패", { exact: true })).toBeVisible();
  await expect(rows).toHaveText(["1. 합성 감자", "2. 합성 양파", "3. 합성 당근"]);
  expect(saves).toHaveLength(2);
  expect(saves[1]).toEqual({ token: branchTokens[1], productIds: [ids[0], ids[2], ids[1]] });
  await page.screenshot({ path: info.outputPath("fixed-board-branch-b-restored-390.png"), fullPage: true });
  await page.goto(`/store?view=order#${branchTokens[0]}`);
  await openOrderBoard(page);
  await expect(rows).toHaveText(["1. 합성 당근", "2. 합성 양파", "3. 합성 감자"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(rows).toHaveText(["1. 합성 당근", "2. 합성 양파", "3. 합성 감자"]);
  expect(saves).toHaveLength(2);
  expect(orderWrites).toBe(0);
  await page.screenshot({ path: info.outputPath("fixed-board-branch-a-retained-1440.png"), fullPage: true });
});

for (const published of [true, false]) test(`fixed board product reaches synthetic order completion within three minutes at 390px (account ${published})`, async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2099-01-04T09:00:00+09:00"));
  const token = "synthetic-fixed-board-checkout";
  const productId = "synthetic-fixed-onion";
  let submitted = 0;
  const started = performance.now();
  await page.route("**/api/storefront", route => {
    if (route.request().method() === "PUT") {
      const input = route.request().postDataJSON();
      expect(input.token).toBe(token);
      expect(input.lines).toEqual([{ productId, promotionId: null, quantity: 1 }]);
      submitted++;
      return route.fulfill({ json: { result: { id: "SYNTHETIC-FIXED-ORDER" } } });
    }
    expect(route.request().method()).toBe("POST");
    return route.fulfill({ json: {
      mobileOrderPages: true, mobileShellV2: true, fixedOrderBoardEnabled: true, quantityStepperEnabled: true,
      homeV2: true, settlementAccount: published ? { bank: "합성 은행", number: "TEST-ACCOUNT", holder: "합성 유통" } : null,
      store: { source: "document", title: "합성 주문판", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "합성 배송지",
        version: 1, validUntil: "2099-12-31", priceAvailable: true, canOrder: true,
        nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05", notice: "", marketPriceNotice: "",
        deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] },
        policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "23:59", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 },
        lines: [{ key: `${productId}:`, productId, promotionId: null, name: "합성 양파", category: "농산", brand: "", spec: "1kg", unit: "봉", badge: "",
          taxType: "exempt", unitPrice: 1000, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null }] },
      preferences: [{ productId, sortOrder: 0, isFavorite: false, isHidden: false }],
      orders: submitted && published ? [{ id: "SYNTHETIC-FIXED-ORDER", deliveryDate: "2099-01-05", status: "submitted", knownTotal: 2300, marketPricePending: true, revision: 1, lines: [] }] : [], historyPage: 1, historyHasMore: false,
    } });
  });
  await page.goto(`/store?view=order#${token}`);
  await openOrderBoard(page);
  await expect(page.getByRole("region", { name: "주문판 품목 순서" })).toContainText("합성 양파");
  await page.getByRole("button", { name: "합성 양파 수량 늘리기" }).click();
  await expect(page.getByTestId("order-dock-summary")).toContainText("1품목 · 합계 1,000원");
  await page.getByRole("button", { name: "장바구니", exact: true }).click();
  const cart = page.getByRole("dialog", { name: "장바구니" });
  await expect(cart).toContainText("합성 양파");
  // 12/15: 휴대폰 장바구니 창 안에서 바로 주문 접수(별도 주문 확인 화면 없음).
  await page.getByRole("region", { name: "주문 확인" }).getByRole("button", { name: "주문 접수" }).click();
  await expect(page.getByRole("region", { name: "접수 완료" })).toContainText("주문이 접수됐습니다");
  // 12/28: 긴 주문번호는 접수 화면에 보이지 않는다.
  await expect(page.getByRole("region", { name: "접수 완료" })).not.toContainText("SYNTHETIC-FIXED-ORDER");
  const receipt = page.getByRole("region", { name: "접수 완료" });
  if (published) {
    await expect(receipt).toContainText("2,300원 + 시가");
    await expect(receipt.getByLabel("입금 계좌")).toContainText("TEST-ACCOUNT");
  } else {
    await expect(receipt).toContainText("주문 내역에서 확인");
    await expect(receipt.getByLabel("입금 계좌")).toHaveCount(0);
  }
  await receipt.getByRole("button", { name: "매장 홈으로" }).click();
  await expect(page).toHaveURL(/view=home/);
  await expect(receipt).toHaveCount(0);
  expect(submitted).toBe(1);
  const elapsedMs = Math.round(performance.now() - started);
  expect(elapsedMs).toBeLessThan(180_000);
  await info.attach("fixed-board-checkout-synthetic.json", { body: JSON.stringify({ width: 390, elapsedMs, submitted, scope: "mocked-storefront-api" }), contentType: "application/json" });
});

for (const width of [390, 1440]) test(`direct decimal quantity keeps the grid and cart total at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  const name = "합성 소수 수량 양파";
  let writes = 0;
  await page.route("**/api/storefront", route => {
    if (route.request().method() !== "POST") { writes++; return route.abort(); }
    return route.fulfill({ json: {
      mobileOrderPages: true, mobileShellV2: true, quantityStepperEnabled: true,
      store: { source: "document", title: "합성 소수 수량", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "합성 배송지",
        version: 1, validUntil: "2099-12-31", priceAvailable: true, canOrder: true,
        nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05", notice: "", marketPriceNotice: "",
        policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "23:59", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 },
        lines: [{ key: productId + ":", productId, promotionId: null, name, category: "농산", brand: "", spec: "1kg", unit: "봉", badge: "",
          taxType: "exempt", unitPrice: 1000, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null }] },
      orders: [], preferences: [], historyPage: 1, historyHasMore: false,
    } });
  });
  await page.goto("/store?view=order#synthetic-decimal-quantity");
  const products = width === 390 ? page.getByRole("list", { name: "주문 품목" }) : page.locator(".common-data-table");
  const input = products.getByRole("textbox", { name: `${name} 수량`, exact: true });
  await expect(page.getByLabel("상품 검색", { exact: true })).toBeVisible();
  const plus = products.getByRole("button", { name: `${name} 수량 늘리기`, exact: true });
  const minus = products.getByRole("button", { name: `${name} 수량 줄이기`, exact: true });
  if (width === 390) {
    for (const step of [minus, plus]) {
      const box = await step.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
    await plus.click();
    await expect(input).toHaveValue("1");
    await minus.click();
    await expect(input).toHaveValue("0");
  }
  await input.fill("1.001");
  await input.blur();
  await expect(input).toHaveValue("1.001");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2)).toBe(true);
  if (width === 390) {
    const confirm = page.getByRole("button", { name: "장바구니", exact: true });
    await expect(confirm).toHaveText("1개 담음 · 주문 확인");
    await expect(confirm).toBeInViewport();
    expect((await confirm.boundingBox())?.height).toBeGreaterThanOrEqual(48);
    await expect(products).toContainText("최근 주문 정보 없음");
  }
  await info.attach(`store-order-${width}`, { body: await page.screenshot(), contentType: "image/png" });
  await input.fill("1.0001");
  await input.blur();
  await expect(input).toHaveValue("1.001");
  await expect(products.getByRole("alert")).toHaveText("수량은 소수 셋째 자리까지 입력해 주세요.");
  if (width === 390) {
    await expect(page.getByTestId("order-dock-summary")).toContainText("1품목 · 합계 1,001원");
    await page.getByRole("button", { name: "장바구니", exact: true }).click();
    const cart = page.getByRole("dialog", { name: "장바구니", exact: true });
    await expect(cart.getByLabel(`${name} 수량`, { exact: true })).toHaveText("1.001");
    await expect(cart).toContainText("1,001원");
  } else {
    const cart = page.getByRole("complementary", { name: "장바구니" });
    await expect(cart.getByTestId("cart-line-amount")).toHaveText("1,000원 × 1.001 = 1,001원");
    await page.getByRole("button", { name: "격자형", exact: true }).click();
    await expect(page.getByRole("list", { name: "주문 품목" }).getByRole("textbox", { name: `${name} 수량`, exact: true })).toHaveValue("1.001");
    await expect(cart.getByTestId("cart-line-amount")).toHaveText("1,000원 × 1.001 = 1,001원");
    await page.getByRole("button", { name: "표형", exact: true }).click();
    await expect(input).toHaveValue("1.001");
    await expect(cart.getByTestId("cart-line-amount")).toHaveText("1,000원 × 1.001 = 1,001원");
  }
  expect(writes).toBe(0);
  await page.screenshot({ path: info.outputPath(`decimal-quantity-cart-${width}.png`), fullPage: true });
});

async function openSharedOrder(page: Page, context: BrowserContext, token: string, productName: string, signIn: () => void, fixture?: { content: DocumentContent; catalog: CatalogLine[] }) {
  const metrics = { scope: "synthetic-modern-checkout-mocked-api-oauth-and-activation", width: page.viewportSize()!.width, publicLinkMs: 0, loginMs: 0, productDisplayMs: 0, searchMs: 0, quantityTotalMs: 0 };
  let member = false, intents = 0;
  const content: DocumentContent = fixture?.content ?? { kind: "sheet", title: "합성 첫 주문 단가표", companyName: "합성 유통", contact: "", recipient: "", footer: "", validUntil: "2099-12-31", theme: "blue", layout: "table", showPrice: true, showBrand: true, showSpec: true,
    display: { columns: 1, promoLayout: "table", info: [], productWidth: 65, priceIncludesTax: false },
    lines: [lineFromCatalog({ id: productId, name: productName, displayName: productName, brand: "", spec: "10kg", unit: "망", price: 12000, taxType: "exempt" })] };
  const document = publicDocumentOutput({ id: "synthetic-version", documentId: "synthetic-document", version: 1, revision: 1, publishedAt: "2099-01-01T00:00:00Z", content, unavailablePromotions: [] }, fixture ? "2099-01-05" : undefined);
  await page.route("**/api/pricing-documents/public", route => route.fulfill({ json: { document, expiresAt: "2099-12-31T00:00:00Z", orderEntry: { available: true, shopping: true, member, cartScope: "synthetic-modern", itemKeys: content.lines.map((_, index) => (index + 10).toString(16).padStart(32, "a")) } } }));
  await page.route("**/api/pricing-documents/order-intent", route => {
    expect(route.request().postDataJSON()).toEqual({ token: "synthetic-modern-document" });
    intents++;
    return route.fulfill({ json: member ? { next: "order", storeUrl: "/store?products=all#" + token } : { next: "kakao", intent: "synthetic.modern" } });
  });
  await page.route("**/api/storefront/catalog", route => {
    const input = route.request().postDataJSON();
    expect(input.token).toBe(token);
    const catalog: CatalogLine[] = fixture?.catalog ?? [{ productId, name: productName, category: "농산", brand: "", spec: "10kg", unit: "망", isMarket: false, taxType: "exempt", price: 12000, todayBasePrice: null, lastDispatch: null, badge: "" }];
    return route.fulfill({ json: { page: 1, hasMore: false, marketPriceNotice: "", lines: catalog.filter(line => !input.q || line.name.includes(input.q)) } });
  });
  // API responses and provider/activation UI are synthetic; the app public button,
  // intent handling, return navigation, catalog, confirmation, and history are exercised.
  const authUrl = "/api/auth/kakao/start?" + new URLSearchParams({ store: "1", companyId: loginAccess.companyId, storeAccountId: loginAccess.storeAccountId });
  await page.route(url => url.pathname === "/store/activate", route => route.fulfill({ contentType: "text/html; charset=utf-8", body: '<main><a target="_blank" href="' + authUrl.replaceAll("&", "&amp;") + '">카카오로 매장 로그인</a><a href="/pricing-document?continueOrder=1#synthetic-modern-document">단가표로 돌아가기</a></main>' }));
  await context.route("**/api/auth/kakao/start?**", route => {
    expect(Object.fromEntries(new URL(route.request().url()).searchParams)).toEqual({ store: "1", companyId: loginAccess.companyId, storeAccountId: loginAccess.storeAccountId });
    member = true; signIn();
    return route.fulfill({ contentType: "text/html; charset=utf-8", body: "<main>합성 카카오 인증 완료</main>" });
  });
  const started = performance.now();
  await page.goto("/pricing-document#synthetic-modern-document");
  if (fixture) {
    for (const line of fixture.content.lines) {
      const row = page.viewportSize()!.width < 768
        ? page.getByRole("list", { name: "단가표 품목", exact: true }).getByRole("listitem").filter({ hasText: line.displayName })
        : page.getByRole("row").filter({ hasText: line.displayName });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText(line.price.toLocaleString("ko-KR"));
    }
    for (const line of fixture.catalog.filter(item => !fixture.content.lines.some(published => published.productId === item.productId)))
      await expect(page.getByText(line.name, { exact: true })).toHaveCount(0);
  }
  const start = page.getByRole("button", { name: "카카오로 시작", exact: true });
  await expect(start).toHaveCount(1);
  await expect(start).toBeVisible();
  metrics.publicLinkMs = Math.round(performance.now() - started);
  const loginStarted = performance.now();
  await start.click();
  await expect(page).toHaveURL(/\/store\/activate#synthetic\.modern$/);
  const popupPromise = context.waitForEvent("page");
  await page.getByRole("link", { name: "카카오로 매장 로그인", exact: true }).click();
  const popup = await popupPromise;
  await expect(popup.getByText("합성 카카오 인증 완료")).toBeVisible();
  await popup.close();
  await page.getByRole("link", { name: "단가표로 돌아가기", exact: true }).click();
  await expect(page).toHaveURL(/\/store\?products=all#/);
  expect(new URL(page.url()).hash).toBe("#" + token);
  expect(intents).toBe(2);
  metrics.loginMs = Math.round(performance.now() - loginStarted);
  return metrics;
}

async function searchProduct(page: Page, productName: string) {
  const categories = page.getByRole("group", { name: "품목 대분류", exact: true });
  await categories.getByRole("button", { name: "농산", exact: true }).click();
  await expect(categories.getByRole("button", { name: "농산", exact: true })).toHaveAttribute("aria-pressed", "true");
  const search = page.getByLabel("상품 검색", { exact: true });
  await search.fill("존재하지않는합성품목");
  await expect(page.getByText(productName, { exact: true })).toHaveCount(0);
  const started = performance.now();
  await search.fill("양파");
  await expect(page.getByText(productName, { exact: true })).toBeInViewport();
  return Math.round(performance.now() - started);
}

for (const width of [1440, 1920, 390]) test(`received=1 비회원 주문은 안내를 줄이고 상품을 먼저 보여 준다 (${width}px)`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  const productName = "합성 받은 단가표 양파";
  const line = { key: productId + ":", productId, promotionId: null, name: productName, category: "농산", brand: "", spec: "10kg", unit: "망", badge: "", taxType: "exempt", unitPrice: 12000, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null };
  const store = { source: "catalog", title: "합성 받은 단가표 주문", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "서울 마포구 합성로 1", version: 1, validUntil: "2099-12-31", priceAvailable: true, canOrder: true, nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05",
    deliveryGuide: "오늘 주문하면 내일 배송", deliveryInfo: { missing: [{ key: "accessNote", label: "적치 위치" }] }, deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] }, notice: "", marketPriceNotice: "", policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "23:59", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 }, lines: [line] };
  await page.route("**/api/storefront/catalog", route => route.fulfill({ json: { page: 1, hasMore: false, marketPriceNotice: "", lines: [{ productId, name: productName, category: "농산", brand: "", spec: "10kg", unit: "망", isMarket: false, taxType: "exempt", price: 12000, todayBasePrice: null, lastDispatch: null, badge: "" }] } }));
  await page.route("**/api/storefront", route => route.fulfill({ json: { store, mobileCommon: true, memberLogin: loginAccess, orders: [], preferences: [], historyPage: 1, historyHasMore: false } }));
  await page.goto("/store?view=order&received=1#synthetic-received");
  const login = page.getByRole("region", { name: "주문 구성원 로그인" });
  await expect(login).toContainText("로그인 후 배송 정보 입력: 적치 위치");
  await expect(page.getByRole("region", { name: "배송 정보 입력 안내" })).toHaveCount(0);
  await expect(page.getByLabel("상품 검색", { exact: true })).toBeInViewport();
  await expect(page.getByRole("group", { name: "품목 대분류", exact: true })).toBeInViewport();
  await expect(page.getByText(productName, { exact: true })).toBeVisible();
  if (width >= 768) {
    await expect(page.getByRole("button", { name: "후결제로 주문 신청", exact: true })).toHaveCount(1);
    await expect(page.getByRole("button", { name: "주문하기", exact: true })).toHaveCount(0);
    expect((await page.locator("main").boundingBox())!.width).toBeGreaterThan(width === 1440 ? 1100 : 1400);
    const cart = await page.getByRole("complementary", { name: "장바구니" }).boundingBox();
    expect(cart!.width).toBeGreaterThanOrEqual(320); expect(cart!.width).toBeLessThanOrEqual(360);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.screenshot({ path: info.outputPath(`received-entry-${width}.png`), fullPage: true });
});

test("CX-153 mobile order moves through cart, confirmation, and receipt", async ({ page, context }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2099-01-05T09:00:00+09:00"));
  const productName = "합성 양파 · 아주 긴 상품명 특대 국내산 친환경 포장";
  const payload = {
    mobileOrderPages: true,
    mobileShellV2: true,
    store: {
      source: "catalog",
      title: "합성 모바일 주문", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "서울 마포구 합성로 1 2층",
      version: 1, validUntil: "2099-12-31", priceAvailable: true, canOrder: true, nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05",
      deliveryGuide: "오늘 주문하면 내일 배송", deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] },
      notice: "", marketPriceNotice: "", policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "23:59", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 },
      lines: [{ key: productId + ":", productId, promotionId: null, name: productName, category: "농산", brand: "", spec: "10kg", unit: "망", badge: "", taxType: "exempt", unitPrice: 12000, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null }],
    },
    deliveryEdit: { companyId: "00000000-0000-4000-8000-000000000001", storeAccountId: "20000000-0000-4000-8000-000000000001" },
    orders: [
      { id: "CX153-TODAY", deliveryDate: "2099-01-05", status: "in_delivery", knownTotal: 12000, requestMemo: "", marketPricePending: false, submittedAt: "2099-01-04T00:00:00Z", revision: 1, lines: [{ product_id: productId, promotion_id: null, product_name: "합성 양파", quantity: 1, sales_unit: "망", unit_price: 12000, total_amount: 12000 }] },
      { id: "CX153-LAST", deliveryDate: "2098-12-31", status: "delivered", knownTotal: 12000, requestMemo: "", marketPricePending: false, submittedAt: "2098-12-30T00:00:00Z", revision: 1, lines: [{ product_id: productId, promotion_id: null, product_name: "합성 양파", quantity: 1, sales_unit: "망", unit_price: 12000, total_amount: 12000 }] },
    ] as Array<{ id: string; deliveryDate: string; status: string; knownTotal: number; requestMemo: string; marketPricePending: boolean; submittedAt: string; revision: number; lines: Array<{ product_id: string; promotion_id: string | null; product_name: string; quantity: number; sales_unit: string; unit_price: number; total_amount: number }> }>, preferences: [], historyPage: 1, historyHasMore: false,
  };
  let submitted = 0, signedIn = false;
  await page.route("**/api/storefront", route => {
    if (route.request().method() === "PUT") {
      expect(signedIn).toBe(true);
      const input = route.request().postDataJSON();
      expect(input.token).toBe(orderToken);
      expect(input.lines).toEqual([{ productId, promotionId: null, quantity: 1 }]);
      expect(input.deliveryDate).toBe(payload.store.selectedDeliveryDate);
      submitted++;
      payload.orders = [{ id: "CX153-ORDER-1", deliveryDate: "2099-01-05", status: "submitted", knownTotal: 12000, requestMemo: "", marketPricePending: false, submittedAt: "2099-01-01T00:00:00Z", revision: 1, lines: [{ product_id: productId, promotion_id: null, product_name: productName, quantity: 1, sales_unit: "망", unit_price: 12000, total_amount: 12000 }] }];
      return route.fulfill({ json: { result: { id: "CX153-ORDER-1" } } });
    }
    return route.fulfill({ json: { ...payload, ...(!signedIn ? { memberLogin: loginAccess } : {}) } });
  });

  const metrics = await openSharedOrder(page, context, orderToken, productName, () => { signedIn = true; });
  const productStarted = performance.now();
  await expect(page.getByText(productName, { exact: true })).toBeVisible();
  expect(await page.getByText(productName, { exact: true }).evaluate(element => element.scrollHeight <= element.clientHeight + 1)).toBe(true);
  metrics.productDisplayMs = Math.round(performance.now() - productStarted);
  metrics.searchMs = await searchProduct(page, productName);
  const quantityStarted = performance.now();
  await page.getByRole("button", { name: `${productName} 수량 늘리기` }).click();
  await expect(page.getByTestId("order-dock-summary")).toContainText("1품목 · 합계 12,000원");
  metrics.quantityTotalMs = Math.round(performance.now() - quantityStarted);
  await page.screenshot({ path: info.outputPath("modern-order-products-390.png"), fullPage: true });
  await page.getByRole("button", { name: "매장 홈으로" }).click();
  await expect(page.getByRole("region", { name: "오늘 배송" })).toContainText("배송 중 · 1품목");
  await page.getByRole("button", { name: "지난번이랑 똑같이 주문" }).click();
  await expect(page.getByTestId("order-dock-summary")).toContainText("1품목 · 합계 12,000원");

  const orderUrl = page.url();
  await page.getByRole("button", { name: "장바구니", exact: true }).click();
  const cartBeforeBack = page.getByRole("dialog", { name: "장바구니", exact: true });
  await expect(cartBeforeBack.getByLabel(`${productName} 수량`, { exact: true })).toHaveText("1");
  await expect(cartBeforeBack).toContainText("12,000원");
  const historyUrl = new URL(orderUrl);
  historyUrl.searchParams.set("view", "history");
  await page.goto(historyUrl.toString());
  await expect(page.getByRole("heading", { name: "주문 내역", exact: true })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(orderUrl);
  await expect(page.getByTestId("order-dock-summary")).toContainText("1품목 · 합계 12,000원");
  const cartAfterBack = page.getByRole("dialog", { name: "장바구니", exact: true });
  if (!await cartAfterBack.isVisible()) await page.getByRole("button", { name: "장바구니", exact: true }).click();
  await expect(cartAfterBack).toContainText(productName);
  await expect(cartAfterBack.getByLabel(`${productName} 수량`, { exact: true })).toHaveText("1");
  await expect(cartAfterBack).toContainText("12,000원");
  expect(submitted).toBe(0);
  await page.screenshot({ path: info.outputPath("modern-cart-history-back-390.png"), fullPage: true });

  await page.reload();
  await page.getByRole("button", { name: "장바구니", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "장바구니" })).toContainText("합성 양파");
  await expect(page.getByRole("region", { name: "주문 확인" })).toContainText("서울 마포구 합성로 1 2층");
  await expect(page.getByRole("region", { name: "주문 확인" })).toContainText("합계 12,000원");
  const confirm = page.getByRole("region", { name: "주문 확인" });
  await expect(confirm).toContainText(`${monthDayLabel(payload.store.selectedDeliveryDate)}(${weekdayLabel(payload.store.selectedDeliveryDate)})`);
  await expect(page.getByRole("button", { name: "주문 접수", exact: true })).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("modern-order-confirm-390.png"), fullPage: true });
  await page.getByRole("button", { name: "주문 접수" }).click();
  await expect(page.getByRole("region", { name: "접수 완료" })).not.toContainText("CX153-ORDER-1");
  await expect(page.getByRole("region", { name: "접수 완료" })).toContainText("12,000원");
  await page.getByRole("button", { name: "배송 현황 보기" }).click();
  await expect(page.getByRole("region", { name: "배송 확인" })).toContainText("CX153-ORDER-1");
  await expect(page.locator('li[aria-current="step"]')).toHaveText("접수됨");
  const history = page.locator('tr[data-store-order-id="CX153-ORDER-1"]');
  await expect(history).toHaveCount(1);
  const historyDetail = page.getByLabel("주문 상세 CX153-ORDER-1", { exact: true });
  await expect(history.getByText("1개 품목", { exact: true })).toBeVisible();
  await expect(historyDetail.getByText(productName, { exact: true })).toBeHidden();
  await historyDetail.locator(":scope > summary").click();
  const historyLine = historyDetail.getByRole("listitem").filter({ hasText: productName });
  await expect(historyLine).toContainText("1망");
  await expect(historyLine).toContainText("12,000원");
  await expect(history).toContainText("2099-01-05");
  await expect(history).toContainText("12,000원");
  expect(submitted).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.screenshot({ path: info.outputPath("modern-order-history-390.png"), fullPage: true });
  console.log("FIRST_ORDER_METRICS " + JSON.stringify(metrics));
  await info.attach("first-order-metrics.json", { body: JSON.stringify(metrics), contentType: "application/json" });
  await expectSupplierOrder(page, payload.store, payload.orders[0]);
  await page.screenshot({ path: info.outputPath("same-first-order-supplier-390.png"), fullPage: true });
});

test("PC store order uses the existing confirmation step", async ({ page, context }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(new Date("2099-01-05T09:00:00+09:00"));
  const productName = "합성 아주 긴 상품명 양파 특대 포장";
  const payload = {
    mobileOrderPages: true,
    store: {
      source: "catalog",
      title: "합성 PC 주문", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "서울 마포구 합성로 1 2층",
      version: 1, validUntil: "2099-12-31", priceAvailable: true, canOrder: true, nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05",
      deliveryGuide: "오늘 주문하면 내일 배송", deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] },
      notice: "", marketPriceNotice: "", policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "23:59", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 },
      lines: [{ key: productId + ":", productId, promotionId: null, name: productName, category: "농산", brand: "", spec: "10kg", unit: "망", badge: "", taxType: "exempt", unitPrice: 12000, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null }],
    },
    orders: [], preferences: [], historyPage: 1, historyHasMore: false,
  };
  let submitted = 0, signedIn = false;
  const order = { id: "PC-ORDER-1", deliveryDate: payload.store.selectedDeliveryDate, status: "submitted", knownTotal: 12000, requestMemo: "", marketPricePending: false, submittedAt: "2099-01-05T00:00:00Z", revision: 1, lines: [{ product_id: productId, promotion_id: null, product_name: productName, quantity: 1, sales_unit: "망", unit_price: 12000, total_amount: 12000 }] };
  await page.route("**/api/storefront", route => {
    if (route.request().method() === "PUT") {
      expect(signedIn).toBe(true);
      const input = route.request().postDataJSON();
      expect(input.token).toBe(orderToken);
      expect(input.lines).toEqual([{ productId, promotionId: null, quantity: 1 }]);
      expect(input.deliveryDate).toBe(payload.store.selectedDeliveryDate);
      submitted++; return route.fulfill({ json: { result: { id: order.id } } });
    }
    return route.fulfill({ json: { ...payload, orders: submitted ? [order] : payload.orders, ...(!signedIn ? { memberLogin: loginAccess } : {}) } });
  });

  const metrics = await openSharedOrder(page, context, orderToken, productName, () => { signedIn = true; });
  const productStarted = performance.now();
  const table = page.getByRole("table");
  const name = table.getByText(productName, { exact: true });
  await expect(name).toBeVisible();
  metrics.productDisplayMs = Math.round(performance.now() - productStarted);
  metrics.searchMs = await searchProduct(page, productName);
  expect(await name.evaluate(element => element.scrollHeight <= element.clientHeight + 1)).toBe(true);
  expect(await table.evaluate(element => element.parentElement!.scrollWidth <= element.parentElement!.clientWidth + 1)).toBe(true);
  const quantity = page.getByRole("textbox", { name: `${productName} 수량` });
  await expect(quantity).toBeInViewport({ ratio: 1 });
  const quantityStarted = performance.now();
  await quantity.fill("1");
  const cart = page.getByRole("complementary", { name: "장바구니" });
  await expect(cart).toContainText("확정된 품목 합계 12,000원");
  metrics.quantityTotalMs = Math.round(performance.now() - quantityStarted);
  await page.screenshot({ path: info.outputPath("modern-order-products-1440.png"), fullPage: true });
  await expect(page.getByRole("button", { name: "주문 확인으로", exact: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "주문하기", exact: true })).toHaveCount(0);
  await cart.getByRole("button", { name: "주문 확인으로" }).click();
  const confirm = page.getByRole("region", { name: "주문 확인" });
  const lines = confirm.getByRole("region", { name: "주문 품목 확인" });
  await expect(lines).toContainText(`${productName} · 1망`);
  await expect(lines).toContainText("12,000원");
  await expect(confirm).toContainText("서울 마포구 합성로 1 2층");
  await expect(confirm).toContainText("합계 12,000원");
  await expect(confirm).toContainText(`${monthDayLabel(payload.store.selectedDeliveryDate)}(${weekdayLabel(payload.store.selectedDeliveryDate)})`);
  await expect(page.getByRole("button", { name: "주문 접수", exact: true })).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("modern-order-confirm-1440.png"), fullPage: true });
  await confirm.getByRole("button", { name: "주문 접수" }).click();
  await expect(page.getByRole("heading", { name: "주문 내역" })).toBeVisible();
  await expect(confirm).toBeHidden();
  const history = page.locator('tr[data-store-order-id="PC-ORDER-1"]');
  await expect(history).toHaveCount(1);
  await expect(history).toContainText(payload.store.selectedDeliveryDate);
  await expect(history).toContainText("12,000원");
  const historyDetail = page.getByLabel("주문 상세 PC-ORDER-1", { exact: true });
  await expect(history.getByText("1개 품목", { exact: true })).toBeVisible();
  await expect(historyDetail.getByText(productName, { exact: true })).toBeHidden();
  await historyDetail.locator(":scope > summary").click();
  const historyLine = historyDetail.getByRole("row").filter({ hasText: productName });
  await expect(historyLine).toContainText("1망");
  await expect(historyLine).toContainText("12,000원");
  expect(submitted).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.screenshot({ path: info.outputPath("modern-order-history-1440.png"), fullPage: true });
  console.log("FIRST_ORDER_METRICS " + JSON.stringify(metrics));
  await info.attach("first-order-metrics.json", { body: JSON.stringify(metrics), contentType: "application/json" });
  await expectSupplierOrder(page, payload.store, order);
  await page.screenshot({ path: info.outputPath("same-first-order-supplier-1440.png"), fullPage: true });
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
  const filters = page.getByRole("group", { name: "품목 보기" }).getByRole("button");
  const firstFilter = await filters.first().boundingBox();
  const lastFilter = await filters.last().boundingBox();
  expect(firstFilter && lastFilter && Math.abs(firstFilter.y - lastFilter.y) < 2).toBe(true);
  const actions = page.getByRole("group", { name: "합성 양파 동작" });
  await expect(actions.getByRole("button", { name: "합성 양파 즐겨찾기" })).toBeVisible();
  await expect(actions.getByRole("button", { name: "더보기" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.getByRole("button", { name: "합성 양파 수량 늘리기" }).click();
  // 12/15: 휴대폰 주문은 담기 → 장바구니 → 주문 확인(주문 줄에 바로 주문 버튼 없음).
  await expect(page.getByRole("region", { name: "주문 요약" }).getByRole("button", { name: "주문하기" })).toHaveCount(0);
  await page.getByRole("button", { name: "장바구니", exact: true }).click();
  await page.getByRole("button", { name: "주문 확인으로", exact: true }).click();
  const confirm = page.getByRole("region", { name: "주문 확인" });
  await expect(confirm).toContainText("빠진 항목: 적치 위치, 배송 연락처");
  await expect(confirm.getByRole("button", { name: "배송 정보 입력" })).toBeVisible();
  await expect(confirm.getByRole("button", { name: "주문 접수" })).toBeDisabled();
  expect(submitted).toBe(0);
});

// UI-only DTO phases: membership/API enforcement is covered separately by 01.
test("protected delivery address follows the verified-store DTO at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const protectedAddress = "합성 비공개 상세주소 1881 시험호";
  const source = {
    source: "document", version: 1, title: "합성 보호 주소 경계", companyName: "합성 유통", footer: "", customerName: "합성 매장 A",
    deliveryAddress: protectedAddress, validUntil: "2099-12-31", priceAvailable: true, canOrder: true,
    nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05", notice: "", marketPriceNotice: "",
    policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "23:59", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 }, lines: [],
  };
  const publicStore = toPublicStorefront(source as Parameters<typeof toPublicStorefront>[0]);
  let phase: "logged-out" | "other-store" | "same-store" = "logged-out";
  let submits = 0;
  const reads: string[] = [];
  await page.route("**/api/storefront", async route => {
    if (route.request().method() !== "POST") { submits++; return route.abort(); }
    expect(route.request().postDataJSON().token).toBe("synthetic-protected-address-a");
    reads.push(phase);
    // The candidate producer's public whitelist is real; verified membership is mocked.
    const store = { ...publicStore, ...(phase === "same-store" ? { deliveryAddress: protectedAddress } : {}) };
    return route.fulfill({ json: { store, ...(phase === "same-store" ? {} : { memberLogin: loginAccess }), orders: [], preferences: [], historyPage: 1, historyHasMore: false } });
  });
  for (const next of ["logged-out", "other-store", "same-store", "other-store", "logged-out"] as const) {
    phase = next;
    const before = reads.length;
    if (before === 0) await page.goto("/store?view=info#synthetic-protected-address-a");
    else await page.reload();
    await expect.poll(() => reads.length).toBeGreaterThan(before);
    await expect(page.getByRole("heading", { name: "매장 정보", exact: true })).toBeVisible();
    await expect(page.getByText(`매장: ${source.customerName}`, { exact: true })).toBeVisible();
    if (phase === "same-store") await expect(page.locator("body")).toContainText(protectedAddress);
    else await expect(page.locator("body")).not.toContainText(protectedAddress);
  }
  expect(submits).toBe(0);
});

// Values match the read-only production-definition PG17 matrix (ordinary/fixed gross × equal/higher).
for (const width of [1440, 390]) test(`one sales link keeps two approved owners' confirmation prices identical at ${width}px`, async ({ browser }, info) => {
  const catalog: CatalogLine[] = ["일반 약속 동일가", "일반 약속 고가", "발행 행사 동일가", "발행 행사 고가", "로그인 후 전체 상품"].map((name, index) => ({
    productId: `30000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, name, category: "농산", brand: "", spec: "1kg", unit: "EA",
    isMarket: false, taxType: index >= 2 && index < 4 ? "taxable" : "exempt", price: index === 4 ? 1200 : index % 2 ? 900 : 700,
    priceIncludesTax: index >= 2 && index < 4, badge: index >= 2 && index < 4 ? "행사" : "", todayBasePrice: null, lastDispatch: null,
  }));
  const content: DocumentContent = { kind: "sheet", title: "합성 고정 영업 단가표", companyName: "합성 유통 A", contact: "", recipient: "", footer: "",
    validUntil: "2099-12-31", theme: "blue", layout: "table", showPrice: true, showBrand: true, showSpec: true, priceContract: "promotion-gross-v1",
    display: { columns: 1, promoLayout: "table", info: [], productWidth: 65, priceIncludesTax: false },
    lines: catalog.slice(0, 4).map((line, index) => ({ ...lineFromCatalog({ id: line.productId, name: line.name, displayName: line.name, brand: "", spec: line.spec, unit: line.unit,
      price: line.price!, taxType: line.taxType }), priceIncludesTax: line.priceIncludesTax,
      promotionId: index >= 2 ? `d0000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}` : null,
      badge: index >= 2 ? "행사" as const : "" as const,
      startsOn: index >= 2 ? "2099-01-01" : null, endsOn: index >= 2 ? "2099-12-31" : null })),
  };
  const confirmations: string[][] = [];
  for (const owner of [1, 2]) {
    const context = await browser.newContext({ baseURL: String(info.project.use.baseURL), viewport: { width, height: 900 } });
    try {
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date("2099-01-05T09:00:00+09:00"));
      let signedIn = false, submits = 0;
      await page.route("**/api/storefront", route => {
        if (route.request().method() !== "POST") { submits++; return route.abort(); }
        expect(route.request().postDataJSON().token).toBe(orderToken);
        return route.fulfill({ json: { mobileOrderPages: true, mobileShellV2: true, quantityStepperEnabled: true,
          store: { source: "catalog", title: content.title, companyName: content.companyName, customerName: "합성 A 지점", deliveryAddress: "합성 배송지 1층",
            version: 1, validUntil: content.validUntil, priceAvailable: signedIn, canOrder: signedIn,
            nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05", notice: "", marketPriceNotice: "",
            policy: { weekdays: [0,1,2,3,4,5,6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "23:59", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 },
            lines: [] }, ...(!signedIn ? { memberLogin: loginAccess } : {}), orders: [], preferences: [], historyPage: 1, historyHasMore: false } });
      });
      await openSharedOrder(page, context, orderToken, catalog[0].name, () => { signedIn = true; }, { content, catalog });
      await expect(page.getByText(catalog[0].name, { exact: true })).toBeVisible();
      for (const line of catalog) {
        const quantity = page.getByRole("textbox", { name: `${line.name} 수량`, exact: true });
        await quantity.fill("1"); await quantity.blur();
      }
      if (width === 390) await page.getByRole("button", { name: "장바구니", exact: true }).click();
      const cart = width === 390 ? page.getByRole("dialog", { name: "장바구니", exact: true }) : page.getByRole("complementary", { name: "장바구니" });
      if (width === 390) {
        const amounts: string[] = [];
        for (const line of catalog) {
          const row = cart.getByRole("listitem").filter({ hasText: `${line.name} · ${line.unit}` });
          await expect(row).toHaveCount(1);
          await expect(row.getByLabel(`${line.name} 수량`, { exact: true })).toHaveText("1");
          await expect(row.locator("strong")).toHaveText(`${line.price!.toLocaleString("ko-KR")}원`);
          amounts.push(await row.locator("strong").innerText());
        }
        confirmations.push(amounts);
      } else {
        const amounts = cart.getByTestId("cart-line-amount");
        await expect(amounts).toHaveText(["700원 × 1 = 700원", "900원 × 1 = 900원", "700원 × 1 = 700원", "900원 × 1 = 900원", "1,200원 × 1 = 1,200원"]);
        confirmations.push(await amounts.allTextContents());
      }
      if (width !== 390) await cart.getByRole("button", { name: "주문 확인으로", exact: true }).click();
      const confirm = page.getByRole("region", { name: "주문 확인", exact: true });
      await expect(confirm).toContainText("합성 배송지 1층");
      await expect(confirm).toContainText("합계 4,400원");
      await expect(confirm.getByRole("button", { name: "주문 접수", exact: true })).toBeEnabled();
      expect(submits).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
      await page.screenshot({ path: info.outputPath(`sales-link-owner-${owner}-confirm-${width}.png`), fullPage: true });
    } finally { await context.close(); }
  }
  expect(confirmations[0]).toEqual(confirmations[1]);
  await info.attach("same-branch-owner-prices.json", { body: JSON.stringify({ width, scope: "synthetic-provider-and-session", confirmations, submitted: 0 }), contentType: "application/json" });
});

for (const width of [1440, 390]) test(`confirmed store order shows its saved payment due at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  await page.route("**/api/store/order-payment-due?**", route => route.fulfill({ json: {
    due: { date: "2026-12-28", rule: "15일" },
  } }));
  await page.goto("/store?fixture=s6-history&view=history");
  await page.getByText("주문 상세", { exact: true }).click();
  await page.getByTestId("store-payment-due").scrollIntoViewIfNeeded();
  await expect(page.getByText(/입금 기한.*2026.*12.*28.*확정 당시 15일/)).toBeVisible();
  await expect(page.getByText("전표 합성-명세서-001 · 11,100원")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.screenshot({ path: info.outputPath(`store-payment-due-${width}.png`), fullPage: true });
});


// CX-N2: server version acceptance is covered separately by source/provisioning unit contracts.
// This scenario proves client continuity only; public/API responses and Kakao callback are synthetic.
for (const width of [390]) test(`CX-N2 old-link latest-publication mocked continuity at ${width}px`, async ({ page }, info) => {
  test.setTimeout(240000);
  page.setDefaultTimeout(15000);
  const signupIntent = `${"a".repeat(80)}.${"b".repeat(43)}`;
  const activationPosts: Array<Record<string, unknown>> = [];
  const linkVersion = { id: "synthetic-expired-v1", validUntil: "2000-01-01" };
  const latestVersion = { id: "synthetic-current-v2", validUntil: "2099-12-31" };
  expect(linkVersion.validUntil < new Date().toISOString().slice(0, 10)).toBe(true);
  expect(latestVersion.validUntil > new Date().toISOString().slice(0, 10)).toBe(true);
  await info.attach("cx-n2-version-scope.json", { body: JSON.stringify({ scope: "synthetic-ui-mocked-api-and-kakao", linkVersion, latestVersion, realAuthentication: false, realOrderWrites: 0 }), contentType: "application/json" });
  page.setDefaultNavigationTimeout(120000);
  await page.setViewportSize({ width, height: 740 });
  await page.route("**/*", route => ["127.0.0.1", "localhost"].includes(new URL(route.request().url()).hostname) ? route.fallback() : route.abort());
  const enabled = true, expired = false; let member = false, catalogReads = 0;
  const itemKey = "a".repeat(32), productId = "00000000-0000-4000-8000-000000000001";
  const cart = [{ key: itemKey, quantity: 3 }];
  const signedToken = `${productId}.${"a".repeat(32)}.${"b".repeat(64)}`;
  await page.route("**/api/pricing-documents/public", route => route.fulfill({ json: {
    expiresAt: "2099-12-31T15:00:00Z",
    document: {
      title: "합성 최신판 단가표", companyName: "합성 유통", kind: "sheet", layout: "cards", theme: "green",
      display: { columns: 2, info: [], productWidth: 65, promoLayout: "table", priceIncludesTax: false },
      validUntil: latestVersion.validUntil, publishedAt: "2026-12-27T00:00:00Z", version: 2, expired,
      lines: [{ displayName: "합성 새우", spec: "1kg", unit: "봉", brand: "", price: expired ? null : 29700, badge: "" }],
    },
    orderEntry: { available: !expired, member, ...(enabled ? { shopping: true, cartScope: "cx70-fixture", itemKeys: [expired ? null : itemKey] } : {}) },
    orderFooter: { status: "available", items: [{ key: "delivery_weekdays", label: "배송 요일", value: "화·목 배송" }] },
  } }));
  await page.goto("/pricing-document#cx70");
  // 위쪽은 품목 하나 가격 대신 주문 안내(배송 요일·기한·문의)를 보여 준다.
  await expect(page.getByRole("heading", { name: "합성 최신판 단가표", exact: true })).toBeVisible();
  await expect(page.getByText("합성 옛판", { exact: true })).toHaveCount(0);
  const firstOrder = page.getByRole("region", { name: "주문 안내", exact: true });
  await expect(firstOrder).toContainText("화·목 배송");
  await expect(firstOrder.getByRole("button")).toHaveCount(0);
  const tabs = page.getByRole("navigation", { name: "공개 문서 보기" });
  await expect(tabs.getByRole("button", { name: "단가표 품목 1", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("29,700원", { exact: true }).filter({ visible: true })).toBeVisible();
  if (width === 1440) await expect(page.getByRole("table")).toHaveCount(1);
  const start = page.getByRole("button", { name: "카카오로 시작", exact: true });
  await expect(start).toBeVisible();

  const quantity = page.getByLabel("합성 새우 수량", { exact: true }).filter({ visible: true });
  await quantity.fill("3");
  await quantity.press("Tab");
  await expect(page.getByText(/담은 품목 1 · 수량 3/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/담은 품목 1 · 수량 3/)).toBeVisible();
  await page.screenshot({ path: info.outputPath(`cx70-link-${width}.png`) });

  await page.route("**/api/pricing-documents/shopping-catalog", route => {
    catalogReads++;
    expect(member).toBe(true);
    expect(route.request().postDataJSON()).toMatchObject({ token: "cx70", page: 1 });
    return route.fulfill({ json: { lines: [{ id: productId, name: "가입 후 상품", spec: "2kg", unit: "봉", price: 2000 }], hasMore: false } });
  });
  await tabs.getByRole("button", { name: /전체 상품/ }).click();
  await expect(page.getByRole("region", { name: "전체 상품" })).toContainText("가입하면 단가 추이 · 전체 상품 · 주문을 이용할 수 있습니다.");
  await expect(page.getByText("29,700원", { exact: true }).filter({ visible: true })).toHaveCount(0);
  expect(catalogReads).toBe(0);
  await page.screenshot({ path: info.outputPath(`cx70-catalog-locked-${width}.png`) });
  await page.route("**/api/pricing-documents/order-intent", route => {
    expect(route.request().postDataJSON()).toEqual({ token: "cx70", cart });
    return route.fulfill({ json: member ? { next: "order", storeUrl: `/store?products=all#${signedToken}`,
      cart: [{ productId, promotionId: null, quantity: 3 }] } : { intent: signupIntent, next: "kakao" } });
  });
  await page.route("**/api/pricing-documents/shopping-cart", route => {
    expect(member).toBe(true);
    expect(route.request().postDataJSON()).toEqual({ token: "cx70" });
    return route.fulfill({ json: { quantities: { [itemKey]: 3 } } });
  });
  // Use the existing isolated activation fixture UI, not a replacement signup HTML page.
  await page.route(url => url.pathname === "/store/activate" && !url.search, route => route.fulfill({ status: 302,
    headers: { location: `/store/activate?fixture=store-owner-activation#${signupIntent}` }, body: "" }));
  await page.route("**/api/auth/kakao/start?**", route => route.fulfill({ status: 302,
    headers: { location: "/store/activate?fixture=store-owner-activation&profile=1" }, body: "" }));
  await page.route("**/api/address-search?**", route => route.fulfill({ json: { results: [{ address: "서울 중구 합성로 1", postalCode: "00000" }] } }));
  await page.route("**/api/store/accounts/activate", route => {
    const body = route.request().postDataJSON() as Record<string, unknown>; activationPosts.push(body);
    if (activationPosts.length === 1) {
      expect(body).toEqual({ onboardingIntent: signupIntent, termsAccepted: true });
      return route.fulfill({ json: { next: "kakao", loginUrl: `/api/auth/kakao/start?store=1&companyId=${loginAccess.companyId}&storeAccountId=${loginAccess.storeAccountId}&activation=1`, termsVersion: "synthetic-terms" } });
    }
    expect(body).toEqual({ store: { storeName: "합성 매장", representativeName: "합성 대표", businessRegistrationNumber: "1234567890",
      phone: "01000000000", address: "서울 중구 합성로 1", addressDetail: "합성 2층" } });
    member = true;
    return route.fulfill({ json: { next: "document", redirectTo: "/pricing-document#cx70" } });
  });
  await start.click({ timeout: 60000 });
  await expect(page).toHaveURL(/\/store\/activate\?fixture=store-owner-activation/, { timeout: 60000 });
  await expect(page.getByText("1/2 카카오로 시작", { exact: true })).toBeVisible({ timeout: 60000 });
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "카카오로 시작 (1분)", exact: true }).click({ timeout: 60000 });
  await expect(page).toHaveURL(/\/store\/activate\?fixture=store-owner-activation&profile=1/, { timeout: 60000 });
  await expect(page.getByText("2/2 매장 정보", { exact: true })).toBeVisible({ timeout: 60000 });
  // The profile fields are server-rendered; wait for the existing client effect before typing.
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("maju_store_owner_profile_draft") !== null), { timeout: 60000 }).toBe(true);
  for (const [label, value] of [["매장명", "합성 매장"], ["사업자 대표자명", "합성 대표"], ["사업자등록번호", "1234567890"],
    ["매장 연락처", "01000000000"], ["매장 주소", "서울 중구 합성로 1"], ["상세주소 (선택)", "합성 2층"]] as const)
    await page.getByLabel(label, { exact: true }).fill(value);
  await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem("maju_store_owner_profile_draft") || "{}").address)).toBe("서울 중구 합성로 1");
  await page.getByRole("button", { name: "주소 검색", exact: true }).click();
  await page.getByRole("button", { name: "서울 중구 합성로 1 (00000)", exact: true }).click();
  await page.getByRole("button", { name: "매장 등록 완료", exact: true }).click({ timeout: 60000 });
  expect(activationPosts).toHaveLength(2);
  await expect(page).toHaveURL(/\/pricing-document\?view=cart#cx70$/);
  const savedCart = page.getByRole("region", { name: "장바구니" });
  await expect(savedCart).toContainText("합성 새우");
  await expect(savedCart).toContainText("3개");
  expect(await page.evaluate(() => localStorage.getItem("maju:public-cart:cx70-fixture"))).toBeNull();
  await page.reload();
  await expect(savedCart).toContainText("3개");
  await page.screenshot({ path: info.outputPath(`cx70-cart-${width}.png`) });
  const companyId=productId,storeAccountId=productId;
  const labels:Record<string,string>={addressDetail:"상세 주소"};async function mockStore(page: Page, state: { missing: string[]; saved: Array<Record<string, unknown>>; profile: boolean; loadFailures?: number }) {
  await page.route("**/api/storefront", (route) => {
    if (route.request().method() === "PUT") return route.fulfill({ json: { result: { id: "o1", revision: 1 } } });
    const eligible = state.missing.length === 0;
    return route.fulfill({ json: { mobileOrderPages: true, sharedCartEnabled: true, store: { title: "합성 단가표", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "서울 중구 합성로 1", version: 1, validUntil: "2099-12-31",
      priceAvailable: true, canOrder: eligible, nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05", notice: "", marketPriceNotice: "",
      deliveryInfo: { missing: state.missing.map((key) => ({ key, label: labels[key] })) },
      policy: { weekdays: [0,1,2,3,4,5,6], holidays: [], cutoffDaysBefore: 1, cutoffTime: "22:00", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 },
      lines: [{ key: `${productId}:`, productId, promotionId: null, name: "합성 새우", category: "", brand: "", spec: "1kg", unit: "봉", badge: "", taxType: "exempt", unitPrice: 29700, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null }] },
    deliveryEdit: { companyId, storeAccountId }, orders: [], preferences: [], historyPage: 1, historyHasMore: false } });
  });
  await page.route("**/api/store/delivery-info**", (route) => {
    const request = route.request(), url = new URL(request.url());
    if (request.method() === "PUT") {
      const body = request.postDataJSON() as Record<string, unknown>; state.saved.push(body);
      state.missing = []; return route.fulfill({ json: { saved: true } });
    }
    if (url.searchParams.has("query")) return route.fulfill({ json: { results: [{ address: "서울 중구 세종대로 110", selectionProof: "synthetic-proof" }] } });
    if (state.loadFailures) {
      state.loadFailures -= 1;
      return route.fulfill({ status: 503, json: { message: "배송 정보를 불러오지 못했습니다." } });
    }
    return route.fulfill({ json: { baseAddress: "서울 중구 합성로 1", addressDetail: "", accessNote: "", deliveryContactPhone: "", receiveMethod: "", hasAccessPassword: false, hasProfile: state.profile,
      required: { profile: state.profile, receiveMethod: state.profile }, missing: [] } });
  });
}

  const state={missing:["addressDetail"],saved:[] as Array<Record<string,unknown>>,profile:false};
  await mockStore(page,state);
  await page.route("**/api/storefront/cart",r=>r.fulfill({json:{lines:[{productId,promotionId:null,quantity:3,updatedAt:"2099-01-01T00:00:00Z",updatedByName:"합성"}]}}));
  let submitted=0;
  await page.route("**/api/storefront",async r=>{if(r.request().method()==="PUT"){submitted++;await new Promise(resolve=>setTimeout(resolve,200));expect(r.request().postDataJSON().lines).toEqual([{productId,promotionId:null,quantity:3}]);return r.fulfill({json:{result:{id:"CXF3-ONE",revision:1,knownTotal:89100}}});}return r.fallback();});
  await page.route("**/api/pricing-documents/order-intent", r => r.fulfill({json:{next:"order",storeUrl:"/store?products=all#"+signedToken}}));
  await page.getByRole("button",{name:"주문 화면 열기",exact:true}).click({ timeout: 60000 });
  await expect(page).toHaveURL(/\/store\?products=all#/,{timeout:60000});
  await expect(page.getByRole("heading",{name:"주문",exact:true})).toBeVisible();
  await expect(page.getByTestId("order-dock-summary")).toContainText("89,100원");
  await page.getByRole("button",{name:"배송 정보 입력",exact:true}).first().click();
  const sheet=page.getByRole("dialog",{name:"배송 정보 입력"});
  await sheet.getByLabel("상세 주소").fill("합성 2층");
  await sheet.getByRole("button",{name:"배송 정보 저장"}).click();
  await expect.poll(()=>state.saved.length).toBe(1);
  await page.getByRole("button",{name:"장바구니",exact:true}).click();
  const box=page.getByRole("region",{name:"장바구니",exact:true});await expect(box).toContainText("합성 새우");await expect(box).toContainText("89,100원");
  const next=page.getByRole("button",{name:"주문 확인으로",exact:true});if(await next.isVisible())await next.click();
  const confirm=page.getByRole("region",{name:"주문 확인",exact:true});await expect(confirm).toContainText("89,100원");expect(submitted).toBe(0);
  await page.getByRole("button",{name:"주문 접수",exact:true}).dblclick({delay:30});await expect(page.getByRole("region",{name:"접수 완료"})).toContainText("주문이 접수됐습니다");await expect(page.getByRole("region",{name:"접수 완료"})).not.toContainText("CXF3-ONE");expect(submitted).toBe(1);
  expect(state.saved).toHaveLength(1);
  await page.screenshot({ path: info.outputPath("cx-n2-latest-confirmed-390.png"), fullPage: true });});