import { expect, test } from "@playwright/test";
import { publicDocumentOutput } from "../../domains/pricing/document-share";
import { publishFirstSheet, registerFromSheet } from "./ops-05-steps";

for (const width of [390, 1440]) test(`OPS-05 발행부터 첫 주문 거래명세서까지 ${width}`, async ({ page, context, baseURL, browser }, info) => {
  if (!baseURL || new URL(baseURL).hostname !== "127.0.0.1") throw Error("CI local only");
  test.setTimeout(190_000);
  page.setDefaultTimeout(25000);
  const { product, published } = await publishFirstSheet(page, width);
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  await page.route("**/api/**", route => route.fulfill({ json: { items: [] } }));
  await page.goto("/revenue/pricing/links");
  const card = page.getByText(/^회사 영업 링크/).first();
  await expect(card).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: "링크 복사", exact: true }).first().click();
  await expect(page.getByText("링크를 복사했습니다.").first()).toBeVisible();
  const path = new URL(await page.evaluate(() => navigator.clipboard.readText())).pathname;
  expect(/^\/(?:c|s)\//.test(path)).toBe(true);

  const store = await browser.newPage({ baseURL, viewport: { width, height: 965 } });
  const day = "2099-01-05";
  const orderId = crypto.randomUUID();
  let received = false, delivered = false, issued = false;
  const reads: string[] = [];
  let submitted = false;
  const login = { companyId: "00000000-0000-4000-8000-000000000001", storeAccountId: crypto.randomUUID(), address: "합성 배송 구역" };
  const { companyId, storeAccountId, address } = login;
  const storeToken = storeAccountId + "." + "e".repeat(32) + "." + "f".repeat(64);
  store.setDefaultTimeout(20000);
  const productId = product.id;
  expect(published.content.lines[0]).toMatchObject({ productId, price: product.price });
  const line = { id: "synthetic-line", name: product.name, quantity: 1, unit: product.unit, unitPrice: product.price, lineAmount: product.price, specification: product.spec };
  const document = { id: crypto.randomUUID(), revision: 1, documentNumber: "S-OPS05", totalAmount: product.price, lines: [line] };
  const order = () => ({ id: orderId, deliveryDate: day, status: delivered ? "delivered" : received ? "received" : "submitted",
    knownTotal: product.price, requestMemo: "", marketPricePending: false, submittedAt: "2099-01-01T00:00:00Z", revision: received ? 2 : 1,
    lines: [{ product_id: productId, product_name: line.name, quantity: line.quantity, sales_unit: line.unit, unit_price: product.price, total_amount: line.lineAmount }]
  });
  const payload = {
    orderDetailsEnabled: true, mobileOrderPages: true,
    mobileShellV2: true, quantityStepperEnabled:true,
    store: {
      source: "document",
      title: "합성 모바일 주문", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: address,
      version: 1, validUntil: "2099-12-31", priceAvailable: true, canOrder: true, nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05",
      deliveryGuide: "오늘 주문하면 내일 배송", deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] },
      notice: "", marketPriceNotice: "", policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "23:59", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 },
      lines: [{ key: productId + ":", productId, promotionId: null, name: product.name, category: "농산", brand: "", spec: product.spec, unit: product.unit, badge: "", taxType: "exempt", unitPrice: product.price, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null }],
    },
    preferences: [], historyPage: 1, historyHasMore: false,
  };
  await store.route("**/api/storefront", route => {
    if (route.request().method() === "POST" && route.request().postDataJSON().orderDetailId) {
      const body = route.request().postDataJSON();
      const allowed = body.token === storeToken && body.orderDetailId === orderId;
      expect(allowed).toBe(true);
      reads.push(body.orderDetailId);
      return route.fulfill({ json: { orderDetail: { id:orderId,status:order().status,delivery_date: day, known_total: product.price, lines: order().lines,
        document: delivered && issued ? document : null } } });
    }
    if (route.request().method() === "PUT") {
      expect(submitted).toBe(false);
      const body = route.request().postDataJSON();
      expect(body.token === storeToken).toBe(true);
      expect(body.lines).toEqual([{ productId, promotionId: null, quantity: 1 }]);
      expect(body.deliveryDate).toBe(day);
      submitted = true;
      return route.fulfill({ json: { result: { id: orderId } } });
    }
    return route.fulfill({ json: { ...payload, homeV2:received, orders: submitted ? [{ ...order(), hasStatement: delivered && issued }] : [] } });
  });
  await store.route("**/api/storefront/catalog*", route => route.fulfill({ json: { page: 1, hasMore: false, marketPriceNotice: "", lines:payload.store.lines.map(item => ({...item,price:item.unitPrice})) } }));
  await registerFromSheet(store, baseURL, info, publicDocumentOutput(published), path, login);
  await expect(store.getByText(product.name, {exact:true}).first()).toBeVisible();
  if (width === 390) await store.getByRole("button", { name: product.name+" 수량 늘리기", exact: true }).click();
  else {
    const qty = store.getByRole("textbox", { name: product.name+" 수량", exact: true });
    await qty.fill("1");
    await qty.blur();
  }
  if (width === 390) await store.getByRole("button", { name: "장바구니", exact: true }).click();
  else await store.getByRole("button", { name: "주문 확인으로", exact: true }).click();
  await store.getByRole("button", { name: "주문 접수", exact: true }).click();
  await expect.poll(() => submitted).toBe(true);
  const customerName = payload.store.customerName;
  await page.route("**/api/orders*", route => {
    if (route.request().method() === "POST") {
      expect(route.request().postDataJSON()).toMatchObject({action:"confirm",orderId,revision:1});
      expect(received).toBe(false);
      received = true;
      return route.fulfill({json:{order:{id:orderId,status:"received",revision:2}}});
    }
    const item = { ...order(), customerName, deliveryAddress:address, orderedBy:"합성 점주", hasMarketPrice:false,
      supplyAmount:product.price, taxAmount:0, updatedAt:"2099-01-01T00:00:00Z", lines:[{ ...line,spec:product.spec,unitPrice:product.price,supply:product.price,tax:0,total:product.price,marketPrice:false,promotion:false}] };
    return route.fulfill({json:{items:[item],statusCounts:{submitted:received?0:1,received:received?1:0},hasMore:false}});
  });
  await page.clock.setFixedTime(new Date(day+"T09:00:00+09:00"));
  await page.goto("/orders", { waitUntil:"domcontentloaded",timeout:70000 });
  await expect(page.getByText(customerName,{exact:true}).first()).toBeVisible();
  await page.getByRole("button", { name: "확인", exact: true }).first().click();
  await expect.poll(()=>received).toBeTruthy();
  const history = "/store?view=history#" + storeToken;
  await store.goto(history);
  await expect(store.getByText("확인됨").first()).toBeVisible();
  const view = store.getByRole("button", {name:"거래명세서",exact:true});
  await expect(view).toHaveCount(0);
  delivered = true; // 배송 완료·전표 발행은 서버 합성 응답으로만 전환한다.
  await store.reload();
  await expect(store.getByText("배송 완료",{exact:true}).first()).toBeVisible();
  await expect(view).toHaveCount(0);
  expect(reads).toEqual([]);
  issued = true;
  await store.reload();
  await view.click();
  await expect(store.locator("summary").filter({hasText:"주문 상세"}).first()).toBeVisible();
  await store.locator("summary").filter({ hasText: "주문 상세" }).first().click();
  await store.getByRole("button", { name: "최신 주문·전표 확인" }).click();
  await expect.poll(() => reads).toEqual([orderId]);
  const statement = store.getByRole("region", {name:"연결 전표"});
  await statement.locator("summary").filter({hasText:"확정 전표"}).click();
  await expect(statement).toContainText(document.documentNumber);
  await expect(statement).toContainText(product.name);
  await expect(statement).toContainText(product.price.toLocaleString("ko-KR") + "원");
  expect(reads).toEqual([orderId]);
  const layout = await statement.evaluate(card => ({
    overflow: globalThis.document.documentElement.scrollWidth > innerWidth,
    small: Array.from(card.querySelectorAll<HTMLElement>("*"))
      .filter(e => e.getClientRects().length && getComputedStyle(e).visibility === "visible" &&
        Array.from(e.childNodes).some(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) &&
        parseFloat(getComputedStyle(e).fontSize) < 12)
      .map(e => ({ tag: e.tagName, size: getComputedStyle(e).fontSize, className: e.className })),
  }));
  expect(layout.overflow).toBe(false);
  await statement.screenshot({path:info.outputPath("statement-" + width + ".png")});
  await info.attach("statement-layout-" + width, { body: JSON.stringify(layout), contentType: "application/json" });
  if (layout.small.length) {
    info.annotations.push({ type: "OPS-05 디자인 후속", description: "연결 전표 12px 미만: " + Array.from(new Set(layout.small.map(e => e.tag + " " + e.size))).join(", ") });
  }
  if (width === 390) expect(layout.small).toEqual([]);
  await store.context().close();
});
