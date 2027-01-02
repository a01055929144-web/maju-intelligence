import { expect, test } from "@playwright/test";

const companyId = "00000000-0000-4000-8000-000000000001";
const address = { address: "서울 합성구 합성로 1", buildingName: "합성빌딩" };
const product = { productId: "p1", name: "합성 양파", category: "채소", spec: "1kg", unit: "망", brand: "", price: 1500, taxType: "exempt", isMarket: false, todayBasePrice: null, lastDispatch: null };

for (const width of [390, 1440]) test("합성 카카오 가입부터 동일 주문 출고·매출전표·입금 " + width, async ({ page, browser }) => {
  test.setTimeout(120_000);
  const viewport = { width, height: 900 };
  await page.setViewportSize(viewport);
  let storeName = "";
  let order: { id: string; quantity: number; deliveryDate: string } | undefined;
  const origin = new URL(test.info().project.use.baseURL!).origin;
  await page.route(/^https?:/, route => new URL(route.request().url()).origin === origin ? route.fallback() : route.abort());
  await page.route("**/api/auth/kakao/**", route =>
    route.fulfill({ status: 302, headers: { location: "/store?fixture=store-direct-signup-new" } }));
  await page.route("**/api/address-search**", route => route.fulfill({ json: { results: [address] } }));
  await page.route("**/api/store/profile", route => {
    const body = route.request().postDataJSON();
    expect(body).toMatchObject({ termsAccepted: true, openingSoon: true, storeName: "합성 식당" });
    storeName = body.storeName;
    return route.fulfill({ status: 201, json: { storeProfileId: crypto.randomUUID() } });
  });
  await page.goto("/store?fixture=store-direct-signup-guest");
  await page.getByRole("link", { name: "카카오로 시작", exact: true }).click();
  await page.getByLabel("매장 이름", { exact: true }).fill("합성 식당");
  await page.getByRole("checkbox", { name: /개업 예정/ }).check();
  await page.getByLabel("매장 주소", { exact: true }).fill("합성로");
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await page.getByRole("button", { name: address.address + " · " + address.buildingName }).click();
  await page.getByLabel("상세 주소", { exact: true }).fill("2층");
  await page.getByRole("checkbox", { name: /이용 약관에 동의/ }).check();
  const registered = page.waitForResponse(response => response.url().endsWith("/api/store/profile") && response.status() === 201);
  await page.getByRole("button", { name: "매장 등록하기", exact: true }).click();
  await registered;

  // 공개 허용된 가입자에게 발급한 합성 링크. 가격 공개 정책은 서버 계약에 맡긴다.
  await page.route("**/api/storefront/**", route => route.fulfill({ json: {} }));
  await page.route("**/api/storefront/catalog", route => {
    const { q } = route.request().postDataJSON();
    return route.fulfill({ json: { lines: product.name.includes(q || "") ? [product] : [], page: 1, hasMore: false, marketPriceNotice: "" } });
  });
  await page.route("**/api/storefront", route => {
    const request = route.request();
    if (request.method() === "PUT") {
      const { lines, deliveryDate } = request.postDataJSON();
      expect(lines).toEqual([expect.objectContaining({ productId: product.productId, quantity: 1 })]);
      expect(order).toBeUndefined();
      order = { id: crypto.randomUUID(), quantity: lines[0].quantity, deliveryDate };
      return route.fulfill({ json: { result: { id: order.id, revision: 1 } } });
    }
    return route.fulfill({ json: { store: {
      source: "catalog", title: "전체 상품", companyName: "합성 유통", customerName: storeName, deliveryAddress: address.address,
      version: 0, validUntil: "2099-12-31", priceAvailable: true, canOrder: true,
      deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] },
      nextDeliveryDate: "2099-01-01", selectedDeliveryDate: "2099-01-01", notice: "", marketPriceNotice: "",
      policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 1, cutoffTime: "22:00", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 }, lines: [],
    }, orders: [], preferences: [], historyPage: 1, historyHasMore: false } });
  });
  await page.goto("/store?view=order#synthetic-journey-token");
  await page.getByRole("button", { name: "전체 상품", exact: true }).click();
  const search = page.waitForRequest(req => req.url().endsWith("/api/storefront/catalog") && req.postDataJSON().q === "양파");
  await page.getByLabel("상품 검색").first().fill("양파");
  await search;
  await expect(page.getByText("1,500원").first()).toBeVisible();
  if (width === 390) await page.getByRole("button", { name: "합성 양파 수량 늘리기" }).click();
  else await page.getByRole("textbox", { name: "합성 양파 수량", exact: true }).fill("1");
  await page.getByRole("button", { name: "후결제로 주문 신청" }).last().click();
  await expect(page.getByText(/주문을 받았습니다/).first()).toBeVisible();
  if (!order) throw new Error("주문 제출 누락");
  const { id, quantity, deliveryDate } = order;
  const owner = await browser.newPage({ viewport, baseURL: new URL(page.url()).origin });
  try {
    expect((await owner.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
    const line = { name: product.name, spec: product.spec, unit: product.unit, quantity, unitPrice: product.price, supply: 1500, tax: 0, total: 1500, marketPrice: false, promotion: false };
    let confirmedId: string | undefined;
    let sale: { id: string; orderId: string; number: string } | undefined;
    let paid = false;
    await owner.route("**/api/orders*", route => {
      if (route.request().method() === "POST") {
        const body = route.request().postDataJSON();
        expect(body).toMatchObject({ action: "confirm", companyId, orderId: id });
        confirmedId = body.orderId;
        return route.fulfill({ json: { order: { status: "received", revision: 2 } } });
      }
      const status = sale ? "in_delivery" : confirmedId ? "received" : "submitted";
      const orderDocument = sale?.orderId === id ? { status: "confirmed", number: sale.number } : undefined;
      return route.fulfill({ json: { items: [{
        id, customerName: storeName, deliveryDate, status, orderDocument, knownTotal: line.total, hasMarketPrice: false,
      submittedAt: "2027-01-01T00:00:00Z", updatedAt: "2027-01-01T00:00:00Z", revision: 1, lines: [line],
    }], statusCounts: { [status]: 1 }, hasMore: false } });
    });
    await owner.goto("/orders");
    await expect(owner.getByText(storeName, { exact: true }).first()).toBeVisible();
    await owner.getByRole("button", { name: "확인", exact: true }).first().click();
    await expect.poll(() => confirmedId).toBe(id);
    await owner.route("**/api/orders/fulfillment*", route => {
      if (route.request().method() === "POST") {
        const body = route.request().postDataJSON();
        expect(body).toMatchObject({ companyId, orderIds: [id] });
        expect(sale).toBeUndefined();
        sale = { id: crypto.randomUUID(), orderId: body.orderIds[0], number: "SALE-" + width };
        return route.fulfill({ json: { orders: [{ orderId: sale.orderId, status: "in_delivery" }] } });
      }
      if (sale) return route.fulfill({ json: { items: [], overview: { deliveryDate, confirmedCount: 0, needsConfirmationCount: 0 } } });
      return route.fulfill({ json: { items: [{
        orderId: confirmedId, customerName: storeName, deliveryDate, territory: "합성", vehicle: "", requestMemo: "",
        productId: product.productId, productName: product.name, specification: product.spec, unit: product.unit,
        quantity, marketPrice: false, trackingEnabled: true, supplierNames: [], mode: "inventory", source: "app", supplier: "매입처 미등록",
      }], overview: { deliveryDate, confirmedCount: 1, needsConfirmationCount: 0 } } });
    });
    await owner.goto("/orders/fulfillment?companyId=" + companyId);
    await expect(owner.getByRole("heading", { name: "출고 준비" })).toBeVisible();
    await owner.getByRole("tab", { name: "상차표", exact: true }).click();
    await expect(owner.getByRole("row").filter({ hasText: product.name })).toContainText(storeName);
    await owner.getByRole("button", { name: "출고 확정", exact: true }).click();
    await owner.getByRole("dialog", { name: "확인" }).getByRole("button", { name: "이 주문 출고 확정" }).click();
    await expect.poll(() => sale?.orderId).toBe(id);
    if (!sale) throw new Error("출고 매출전표 누락");
    const document = sale;
    await owner.goto("/orders?companyId=" + companyId + "&orderId=" + id);
    const name = storeName + " 주문 상세";
    const detail = owner.getByRole("dialog", { name }).or(owner.getByRole("region", { name }));
    await expect(detail.getByText("확정 · " + document.number, { exact: true })).toBeVisible();
    await expect(detail.getByRole("link", { name: "연결 매출전표 보기" })).toHaveAttribute("href", "/operations/documents?orderId=" + id);

    const customer = { id: crypto.randomUUID(), name: storeName };
    await owner.route("**/api/business-documents**", route => route.fulfill({ json:
      new URL(route.request().url()).searchParams.get("mode") === "options"
        ? { customers: [customer], suppliers: [], products: [], supplierProducts: [] } : { items: [] },
    }));
    await owner.route("**/api/partner-ledger**", route => {
      if (route.request().method() === "POST") {
        expect(route.request().postDataJSON()).toMatchObject({
          partnerId: customer.id, partnerType: "customer", documentId: document.id, amount: line.total,
        });
        paid = true;
        return route.fulfill({ json: { entry: { id: crypto.randomUUID() } } });
      }
      return route.fulfill({ json: {
        paymentEnabled: true, documentPaymentEnabled: true, openingBalance: 0,
        closingBalance: paid ? 0 : line.total, entries: [],
        documents: [{ id: document.id, document_number: document.number, remaining_amount: paid ? 0 : line.total }],
      } });
    });
    await owner.goto("/operations/documents");
    await owner.getByRole("button", { name: "거래처원장", exact: true }).click();
    await owner.getByLabel("원장 거래처", { exact: true }).selectOption(customer.id);
    await owner.getByRole("button", { name: "원장 조회", exact: true }).click();
    const allocation = owner.getByLabel("입금 배분 전표");
    await allocation.selectOption(document.id);
    await expect(allocation.locator("option:checked")).toContainText(document.number);
    await owner.getByRole("button", { name: "입금 등록", exact: true }).click();
    const receipt = owner.getByRole("dialog", { name: "입금 등록" });
    await receipt.getByLabel("입금액").fill(String(line.total));
    await receipt.getByRole("button", { name: "배분 확인", exact: true }).click();
    await owner.getByRole("dialog", { name: document.number + " 입금 배분" }).getByRole("button", { name: "입금 확정" }).click();
    await expect.poll(() => paid).toBe(true);
    await expect(allocation.locator("option").filter({ hasText: document.number })).toHaveCount(0);
  } finally {
    await owner.close();
  }
});
