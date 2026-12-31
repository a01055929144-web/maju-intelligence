import { selectReviewPrices } from "./pricing-review-fixture";
import { expect, type Browser, type Page, type TestInfo } from "@playwright/test";
import { type DocumentContent } from "../../domains/pricing/document";
import { publicDocumentOutput } from "../../domains/pricing/document-share";

const defaultProduct = { id: "20000000-0000-4000-8000-0000000000a1", name: "합성 우유", displayName: "합성 우유", active: true, brand: "", spec: "1L", unit: "EA", price: 2000, taxType: "exempt" as const };

export async function publishFirstSheet(page: Page, width: number, product = defaultProduct) {
  let id: string;

  let revision = 0;
  let published: { id: string; documentId: string; version: number; revision: number; content: DocumentContent; publishedAt: string; unavailablePromotions: never[] } | undefined;
  let versionReads = 0;
  let content: DocumentContent;
  const calls: Array<{ action: string; expected?: number }> = [];
  const draft = () => ({ id, revision, content, updatedAt: "2026-12-27T00:00:00Z", recalculation: { publishedAt: published?.publishedAt ?? null, needsRecalculation: false, changedProductCount: 0 } });
  await page.setViewportSize({ width, height: 1000 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/price-sheets?*", route => route.fulfill({ json: { items: [product], pageSize: 50, total: 1 } }));
  await page.route("**/api/pricing-documents**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/catalog-index")) return route.fulfill({ json: { items: [product] } });
    const body = route.request().method() === "POST" ? route.request().postDataJSON() : {};
    const action = body.action || url.searchParams.get("action") || "list";
    let result: unknown = [];
    if (action === "list") result = { items: revision ? [draft()] : [], total: revision };
    if (action === "profile") result = { revision: 0, content: { companyName: "합성 회사", contact: "", footer: "" } };
    if (action === "catalog") result = { items: [product], total: 1 };
    if (action === "versions") {
      if (published) versionReads++;
      result = published ? [published] : [];
    }
    if (action === "save") {
      expect(body.expected).toBe(0);
      expect(body.content.lines.map((line: { productId: string }) => line.productId)).toEqual([product.id]);
      expect(body.id).toEqual(expect.any(String));
      id = body.id;
      content = body.content;
      revision++;
      calls.push({ action, expected: body.expected });
      result = draft();
    }
    if (action === "publish") {
      expect(body).toMatchObject({ id, expected: 1 });
      calls.push({ action, expected: body.expected });
      published = { id: crypto.randomUUID(), documentId: id, version: 1, revision, content: structuredClone(content),
        publishedAt: new Date().toISOString(), unavailablePromotions: [] };
      result = published;
    }
    return route.fulfill({ json: { result, manager: true } });
  });
  await page.goto("/revenue/pricing/documents");
  await page.getByRole("button", { name: "상품으로 첫 단가표 만들기" }).click();
  const picker = page.getByRole("dialog", { name: "단가표에 담을 상품 선택" });
  await expect(picker.getByRole("status")).toContainText("담을 상품 1개");
  await picker.getByRole("button", { name: "초안 작성 시작" }).click();
  const title = page.getByRole("textbox", { name: "문서 제목", exact: true }).first();
  await expect(title).toHaveValue("단가표");
  await title.fill("합성 첫 발행");
  await selectReviewPrices(page, [product]);
  await page.getByRole("button", { name: "저장하고 버전 확정", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /버전 1을 확정했습니다/ })).toBeVisible();
  expect(published?.content.lines).toMatchObject([{ productId: product.id, price: product.price }]);
  const before = versionReads;
  await page.reload();
  await page.getByRole("button", { name: "합성 첫 발행", exact: true }).click();
  await expect.poll(() => versionReads).toBeGreaterThan(before);
  await expect(page.getByRole("group", { name: /^최신 버전 1/ })).toBeVisible();
  await expect(title).toHaveValue("합성 첫 발행");
  expect(calls).toEqual([{ action: "save", expected: 0 }, { action: "publish", expected: 1 }]);
  if (!published) throw Error("Synthetic version missing");
  return { product, published };
}

export async function registerFromSheet(page: Page, baseURL: string, info: TestInfo, published: ReturnType<typeof publicDocumentOutput>, salesPath?: string, login?: {companyId:string;storeAccountId:string;address:string}) {
  const token = "a".repeat(32) + "." + "b".repeat(64);
  const width = page.viewportSize()!.width;
  if (salesPath) await page.route(salesPath, route => route.fulfill({ status: 302, headers: { location: "/pricing-document#" + token } }));
  const {companyId,storeAccountId,address}=login??{companyId:crypto.randomUUID(),storeAccountId:crypto.randomUUID(),address:"합성 배송 구역"};
  const intent = "c".repeat(80) + "." + "d".repeat(43);

  const steps: string[] = [];
  const storeToken = storeAccountId + "." + "e".repeat(32) + "." + "f".repeat(64);
  const redirect = (location: string) => ({ status: 302, headers: { location } });
  await page.context().route("**/*", async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== new URL(baseURL).origin) return route.abort();
    const path = url.pathname;
    if (path === "/store/activate" && !url.searchParams.has("fixture")) {
      url.searchParams.set("fixture", "store-owner-activation");
      return route.fulfill({ response: await route.fetch({ url: url.href, maxRedirects: 0 }) });
    }
    if (!path.startsWith("/api/")) return route.continue();
    if (path === "/api/pricing-documents/public") {
      expect(req.postDataJSON().token === token).toBeTruthy();
      return route.fulfill({ json: { document: published, expiresAt: "2099-12-31T14:59:59Z", acceptanceAvailable: false,
        orderEntry: { available: true, companyName: "합성 유통", title: "합성 발행본", version: 1 } } });
    }
    if (path === "/api/pricing-documents/order-intent") {
      expect(req.postDataJSON().token === token).toBeTruthy();
      if (!steps.length) {
        steps.push("intent");
        return route.fulfill({ json: { next: "kakao", intent } });
      }
      expect(steps.at(-1)).toBe("registered");
      steps.push("order");
      return route.fulfill({ json: { next: "order", storeUrl: "/store?products=all#" + storeToken } });
    }
    if (path === "/api/store/accounts/activate") {
      const body = req.postDataJSON();
      if (steps.at(-1) === "intent") {
        expect(body.onboardingIntent === intent && body.termsAccepted === true).toBeTruthy();
        steps.push("consent");
        return route.fulfill({ json: { next: "kakao", loginUrl: "/api/auth/kakao/start?" + new URLSearchParams({ store:"1", activation:"1", companyId, storeAccountId }) } });
      }
      expect(steps.at(-1)).toBe("callback");
      expect(body.store).toMatchObject({ storeName:"합성 매장", address, addressDetail:"합성 상세", representativeName:"합성 담당", businessRegistrationNumber:"0".repeat(10), phone:"0".repeat(10) });
      steps.push("registered");
      return route.fulfill({ json: { redirectTo: "/pricing-document#" + token } });
    }
    if (path === "/api/auth/kakao/start") {
      expect(steps.at(-1)).toBe("consent");
      expect(url.searchParams.get("companyId") === companyId && url.searchParams.get("storeAccountId") === storeAccountId && url.searchParams.get("activation") === "1").toBeTruthy();
      steps.push("start");
      return route.fulfill({ contentType: "text/html", body: `<script>location.replace("/api/auth/kakao/callback?code=fixture&state=synthetic")</script>` });
    }
    if (path === "/api/auth/kakao/callback" && url.search === "?code=fixture&state=synthetic" && steps.at(-1) === "start") {
      steps.push("callback");
      return route.fulfill(redirect("/store/activate?profile=1&fixture=store-owner-activation"));
    }
    if (path === "/api/address-search" && url.searchParams.get("query") === address) return route.fulfill({ json:{results:[{address,postalCode:"0".repeat(5)}]} });
    return route.abort();
  });
  async function capture(step: string) {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({path:info.outputPath(step+"-"+width+".png"),fullPage:true});
  }
  await page.goto(salesPath ?? ("/pricing-document#" + token), { waitUntil: "domcontentloaded" });
  await page.getByRole("button",{name:"이 단가로 주문 시작",exact:true}).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button",{name:"카카오로 시작 (1분)"}).click();
  await expect(page.getByText("2/2 매장 정보",{exact:true})).toBeVisible();
  // 콜백 직후 서버에서 그린 입력칸에 수화 전에 입력하면 초안 복원 시 사라진다.
  await page.waitForFunction(key => sessionStorage.getItem(key) !== null, "maju_store_owner_profile_draft", {timeout: 15000});
  await capture("callback");
  await page.getByLabel("매장 주소", {exact:true}).fill(address);
  await expect(page.getByLabel("매장 주소", {exact:true})).toHaveValue(address);
  await page.getByRole("button",{name:"주소 검색"}).click();
  await page.getByRole("button",{name:/합성 배송 구역/}).click();
  await expect(page.getByLabel("매장 주소",{exact:true})).toHaveValue(address);
  for(const [label,value] of [["매장명","합성 매장"],["대표자명","합성 담당"],["사업자등록번호","0".repeat(10)],["연락처","0".repeat(10)],["상세주소","합성 상세"]]) {
    const field = page.getByLabel(label, {exact:label==="매장명"});
    await field.fill(value);
    await field.press("Tab");
    await expect(field).toHaveValue(value);
  }
  await capture("address");
  await page.getByRole("button",{name:"매장 등록 완료",exact:true}).click();
  await page.waitForURL(url=>url.pathname==="/store" && url.searchParams.get("products")==="all", { waitUntil: "domcontentloaded", timeout: 90000 });
  await capture("order-entry");
  expect(steps).toEqual(["intent","consent","start","callback","registered","order"]);

}


export async function receiveFirstOrder(
  page: Page, browser: Browser, baseURL: string, info: TestInfo,
  { product, published }: Awaited<ReturnType<typeof publishFirstSheet>>,
) {
  const context = page.context();
  const width = page.viewportSize()!.width;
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
  let received = false;
  const state = { delivered: false, issued: false };
  const reads: string[] = [];
  let submitted = false;
  const login = { companyId: "00000000-0000-4000-8000-000000000001", storeAccountId: crypto.randomUUID(), address: "합성 배송 구역" };
  const { storeAccountId, address } = login;
  const storeToken = storeAccountId + "." + "e".repeat(32) + "." + "f".repeat(64);
  store.setDefaultTimeout(75_000);
  store.setDefaultNavigationTimeout(100_000);
  const productId = product.id;
  expect(published.content.lines[0]).toMatchObject({ productId, price: product.price });
  const line = { id: "synthetic-line", name: product.name, quantity: 1, unit: product.unit, unitPrice: product.price, lineAmount: product.price, specification: product.spec };
  const document = { id: crypto.randomUUID(), revision: 1, documentNumber: "S-OPS05", totalAmount: product.price, lines: [line] };
  const order = () => ({ id: orderId, deliveryDate: day, status: state.delivered ? "delivered" : received ? "received" : "submitted",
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
        document: state.delivered && state.issued ? document : null } } });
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
    return route.fulfill({ json: { ...payload, homeV2:received, orders: submitted ? [{ ...order(), hasStatement: state.delivered && state.issued }] : [] } });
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
  return { store, state, reads, orderId, customerName, day, line, login, document };
}
