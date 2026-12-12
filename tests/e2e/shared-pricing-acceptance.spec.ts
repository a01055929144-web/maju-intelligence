import { expect, test } from "@playwright/test";

test("legacy public quote uses mobile cards and keeps the desktop table", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/quote/40000000-0000-4000-8000-000000000001");

  const cards = page.getByRole("list", { name: "견적 품목" });
  await expect(cards).toBeVisible();
  await expect(cards.getByRole("listitem")).toHaveCount(2);
  await expect(cards).toContainText("아주 긴 상품명이 여러 줄에서도 잘리지 않고 읽혀야 하는 합성 테스트 상품");
  await expect(cards).toContainText("대용량 1kg × 12입 / BOX");
  await expect(cards).toContainText("3 × 12,500원");
  await expect(cards).toContainText("37,500원");
  await expect(page.getByText("부가세").locator("..")).toContainText("3,409원");
  await expect(page.getByText("총액").locator("..")).toContainText("53,500원");
  const table = page.locator("table");
  await expect(table).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(cards).toBeHidden();
  await expect(table).toBeVisible();
  await expect(table.getByRole("columnheader")).toHaveCount(5);
  await expect(table).toContainText("면세 신선 상품");
});
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { publicDocumentOutput } from "../../domains/pricing/document-share";
import { lineFromCatalog, type DocumentContent } from "../../domains/pricing/document";

for (const width of [1440, 390]) for (const shopping of [false, true]) test(`CX-93 expired document keeps only opted-in inquiry at ${width}px shopping=${shopping}`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  const content: DocumentContent = { kind: "sheet", title: "합성 기간 지난 단가표", companyName: "합성 발행 회사", contact: "PRIVATE-CONTACT-CANARY", recipient: "", footer: "",
    validUntil: "2020-01-01", theme: "blue", layout: "table", showPrice: true, showBrand: true, showSpec: true,
    display: { columns: 1, promoLayout: "table", info: [], productWidth: 65, priceIncludesTax: true },
    lines: [lineFromCatalog({ id: "50000000-0000-4000-8000-000000000001", name: "합성 만료 품목", displayName: "합성 만료 품목", brand: "", spec: "1kg", unit: "봉", price: 98765, taxType: "exempt" })] };
  let available = true, guidance = true, revoked = false, intents = 0;
  await page.route("**/api/pricing-documents/order-intent", route => { intents++; return route.fulfill({ status: 404, json: {} }); });
  await page.route("**/api/pricing-documents/public", route => revoked ? route.fulfill({ status: 404, json: { message: "공유 문서를 사용할 수 없습니다." } }) : route.fulfill({ json: {
    document: publicDocumentOutput({ id: "v", documentId: "d", version: 1, revision: 1, publishedAt: "2020-01-01T00:00:00Z", content, unavailablePromotions: [] }),
    expiresAt: "2099-12-31T15:00:00Z", orderGuidanceAvailable: guidance,
    inquiry: available ? { status: "available", phone: "01000000000", label: "합성 문의" } : { status: "not_configured" },
    orderEntry: { available: false, ...(shopping ? { shopping: true, cartScope: "cx93", itemKeys: [null] } : {}) },
  } }));
  const publicLinkStarted = performance.now();
  await page.goto("/pricing-document#cx93");
  await expect(page.getByRole("region", { name: "기간 지난 단가표" })).toContainText("기간이 지나 이 단가표로는 주문할 수 없습니다");
  await expect(page.getByText("합성 만료 품목", { exact: true }).filter({ visible: true })).toBeVisible();
  const metrics = { scope: "synthetic-ui-mocked-api", scenario: "expired-public-document", width, shopping, publicLinkMs: Math.round(performance.now() - publicLinkStarted) };
  console.log("FIRST_ORDER_METRICS " + JSON.stringify(metrics));
  await info.attach("first-order-metrics.json", { body: JSON.stringify(metrics), contentType: "application/json" });
  await expect(page.locator(".opacity-50").first()).toBeVisible();
  await expect(page.getByText("98,765원", { exact: true })).toHaveCount(0);
  const inquiry = page.getByRole("region", { name: "발행 회사 문의" });
  const call = inquiry.getByRole("link", { name: "담당자에게 전화", exact: true });
  await expect(call).toHaveAttribute("href", "tel:01000000000");
  await expect(inquiry.getByText("010-0000-0000", { exact: true })).toHaveCSS("font-size", "24px");
  expect((await call.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await expect(page.getByRole("button", { name: "주문 기간 종료" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "합성 만료 품목 수량 늘리기" })).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("CANARY");
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
  await page.screenshot({ path: info.outputPath(`cx93-expired-${width}-${shopping}.png`), fullPage: true });
  available = false; await page.reload();
  await expect(inquiry).toContainText("공개 문의 연락처가 등록되지 않았습니다"); await expect(call).toHaveCount(0);
  guidance = false; await page.reload(); await expect(page.locator(".opacity-50")).toHaveCount(0);
  revoked = true; await page.reload(); await expect(inquiry).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("공유 문서를 사용할 수 없습니다"); expect(intents).toBe(0);
});

for (const width of [1440, 390]) test(`saved consent uses real API contract snapshots on public documents at ${width}px`, async ({ page }, info) => {
  const flow = JSON.parse(await readFile("test-results/readonly-pg17/public-inquiry-api/flow.json", "utf8")) as {
    publicUrl: string; savedOff: { kit: Record<string, unknown> }; savedOn: { kit: Record<string, unknown> };
    savedWithdrawal: { kit: Record<string, unknown> }; defaultOff: unknown; enabled: unknown; withdrawn: unknown;
    priceExpired: unknown; expired: unknown; revoked: unknown;
  };
  await page.setViewportSize({ width, height: 900 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  let saved = flow.savedOff, publicBody = flow.defaultOff, publicStatus = 200, saves = 0;
  await page.route(/\/api\/sales-kit(?:\?|$)/, route => {
    if (route.request().method() === "PUT") {
      const body = route.request().postDataJSON();
      expect(body.contactPhone).toBe("01000000000"); expect(body.contactLabel).toBe("합성 공개 문의");
      expect(body.publicContactEnabled).toBe(saves === 0);
      saved = body.publicContactEnabled ? flow.savedOn : flow.savedWithdrawal;
      publicBody = body.publicContactEnabled ? flow.enabled : flow.withdrawn; saves++;
      return route.fulfill({ json: saved });
    }
    return route.fulfill({ json: { canEdit: true, fallbackPhone: "01099999999", kit: saved.kit } });
  });
  await page.route("**/api/pricing-documents/public", route => {
    expect(route.request().postDataJSON()).toEqual({ token: flow.publicUrl.split("#")[1] });
    return route.fulfill({ status: publicStatus, json: publicBody });
  });
  await page.goto(flow.publicUrl);
  const call = page.getByRole("link", { name: "발행 회사에 전화 문의", exact: true });
  await expect(page.getByRole("region", { name: "발행 회사 문의" })).toContainText("공개 문의 연락처가 등록되지 않았습니다");
  await expect(call).toHaveCount(0);
  await page.goto("/dashboard/settings/sales");
  const consent = page.getByRole("checkbox", { name: "공개 문서에 문의 연락처 표시" });
  await expect(consent).not.toBeChecked(); await consent.check();
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.getByText("저장했습니다. 리드 상세의 보낼 문구 아래에 바로 반영됩니다.")).toBeVisible();
  await page.goto(flow.publicUrl); await expect(call).toHaveAttribute("href", "tel:01000000000");
  await expect(page.locator("body")).not.toContainText("01099999999");
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
  await page.screenshot({ path: info.outputPath(`saved-public-inquiry-${width}.png`), fullPage: true });
  publicBody = flow.priceExpired; await page.reload(); await expect(call).toBeVisible();
  await expect(page.getByRole("button", { name: "주문 기간 종료" })).toBeDisabled();
  await page.goto("/dashboard/settings/sales"); await expect(consent).toBeChecked(); await consent.uncheck();
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.getByText("저장했습니다. 리드 상세의 보낼 문구 아래에 바로 반영됩니다.")).toBeVisible();
  await page.goto(flow.publicUrl); await expect(call).toHaveCount(0);
  await expect(page.getByRole("region", { name: "발행 회사 문의" })).toContainText("공개 문의 연락처가 등록되지 않았습니다");
  publicStatus = 404; publicBody = flow.expired; await page.reload();
  await expect(page.getByRole("region", { name: "발행 회사 문의" })).toHaveCount(0);
  publicBody = flow.revoked; await page.reload();
  await expect(page.getByRole("status")).toContainText("공유 문서를 사용할 수 없습니다"); await expect(call).toHaveCount(0);
  expect(saves).toBe(2);
});

for (const width of [1440, 390]) test(`public inquiry requires explicit contact and survives only a readable link at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  await page.clock.install({ time: new Date("2026-11-21T00:00:00Z") });
  const content: DocumentContent = { kind: "sheet", title: "합성 문의 단가표", companyName: "합성 발행 회사",
    contact: "PRIVATE-CONTACT-CANARY", recipient: "PRIVATE-RECIPIENT-CANARY", footer: "PRIVATE-FOOTER-CANARY",
    validUntil: "2099-12-31", theme: "blue", layout: "table", showPrice: true, showBrand: true, showSpec: true,
    display: { columns: 1, promoLayout: "table", info: [], productWidth: 65, priceIncludesTax: true },
    lines: [lineFromCatalog({ id: "50000000-0000-4000-8000-000000000001", name: "합성 품목", displayName: "합성 품목", brand: "", spec: "1kg", unit: "봉", price: 1000, taxType: "exempt" })] };
  let inquiry: { status: string; phone?: string; label?: string } = { status: "not_configured" };
  let expiresAt = "2099-12-31T15:00:00Z", revoked = false, intents = 0;
  await page.route("**/api/pricing-documents/order-intent", route => { intents++; return route.fulfill({ status: 503, json: {} }); });
  await page.route("**/api/pricing-documents/public", route => {
    expect(route.request().postDataJSON()).toEqual({ token: "synthetic-inquiry" });
    return revoked ? route.fulfill({ status: 404, json: { message: "공유 문서를 사용할 수 없습니다." } }) : route.fulfill({ json: {
      document: publicDocumentOutput({ id: "version", documentId: "document", version: 1, revision: 1, publishedAt: "2026-11-21T00:00:00Z", content, unavailablePromotions: [] }),
      expiresAt, inquiry, orderEntry: { available: false },
    } });
  });
  await page.goto("/pricing-document#synthetic-inquiry");
  const region = page.getByRole("region", { name: "발행 회사 문의" });
  const call = region.getByRole("link", { name: "발행 회사에 전화 문의", exact: true });
  await expect(region).toContainText("공개 문의 연락처가 등록되지 않았습니다"); await expect(call).toHaveCount(0);
  inquiry = { status: "available", phone: "01000000000", label: "합성 문의 담당" };
  await page.reload();
  await expect(call).toHaveAttribute("href", "tel:01000000000");
  await expect(region).toContainText("합성 발행 회사 · 합성 문의 담당 · 010-0000-0000");
  expect((await call.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
  await expect(page.locator("body")).not.toContainText("CANARY");
  await page.screenshot({ path: info.outputPath(`public-inquiry-${width}.png`), fullPage: true });
  await page.emulateMedia({ media: "print" }); await expect(region).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  content.validUntil = "2020-01-01"; await page.reload();
  await expect(call).toBeVisible(); await expect(page.getByRole("button", { name: "주문 기간 종료" })).toBeDisabled();
  inquiry = { status: "unavailable" }; await page.reload();
  await expect(region).toContainText("문의 연락처를 확인하지 못했습니다"); await expect(call).toHaveCount(0);
  inquiry = { status: "available", phone: "javascript:alert(1)", label: "unsafe" };
  await region.getByRole("button", { name: "문의 연락처 다시 확인" }).click();
  await expect(region).toContainText("문의 연락처를 확인하지 못했습니다"); await expect(call).toHaveCount(0);
  inquiry = { status: "available", phone: "020000000", label: "" };
  await region.getByRole("button", { name: "문의 연락처 다시 확인" }).click();
  await expect(call).toHaveAttribute("href", "tel:020000000"); await expect(region).toContainText("발행 회사");
  inquiry = { status: "not_configured" }; await page.reload(); await expect(call).toHaveCount(0);
  inquiry = { status: "available", phone: "01000000000", label: "합성 문의" };
  expiresAt = "2026-11-21T00:01:00Z"; await page.reload(); await expect(call).toBeVisible();
  await page.clock.fastForward(61_000); await expect(region).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("링크 열람기간이 끝났습니다");
  revoked = true; await page.reload(); await expect(region).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("공유 문서를 사용할 수 없습니다");
  expect(intents).toBe(0);
});

for (const width of [1440, 390]) test(`explicit acceptance preserves retry and link boundaries at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  const content: DocumentContent = { kind: "quote", title: "합성 수락 견적", companyName: "합성 유통", contact: "", recipient: "", footer: "", validUntil: "2099-12-31", theme: "blue", layout: "table", showPrice: true, showBrand: true, showSpec: true,
    display: { columns: 1, promoLayout: "table", info: [], productWidth: 65, priceIncludesTax: true },
    lines: [lineFromCatalog({ id: "50000000-0000-4000-8000-000000000001", name: "합성 품목", displayName: "합성 품목", brand: "", spec: "1kg", unit: "봉", price: 1000, taxType: "taxable" })] };
  const document = publicDocumentOutput({ id: "version", documentId: "document", version: 1, revision: 1, publishedAt: "2026-11-08T00:00:00Z", content, unavailablePromotions: [] });
  const inputs: Record<string, unknown>[] = [];
  let mode = "retry";
  await page.route("**/api/pricing-documents/public", route => {
    const token = route.request().postDataJSON().token;
    if (token === "revoked") return route.fulfill({ status: 404, json: { message: "공유 문서를 사용할 수 없습니다." } });
    return route.fulfill({ json: { document, expiresAt: "2099-01-01T00:00:00Z", acceptanceAvailable: token !== "off" } });
  });
  await page.route("**/api/pricing-document-acceptance", route => {
    const input = route.request().postDataJSON(); inputs.push(input);
    expect(Object.keys(input).sort()).toEqual(["idempotencyKey", "shareToken"]);
    if (mode === "retry" && inputs.length === 1) return route.fulfill({ status: 503, json: { message: "합성 응답 유실. 다시 시도해 주세요." } });
    return route.fulfill({ json: { documentVersionId: "version", kind: "quote", needsReview: mode === "review", orderEnabled: mode !== "review", orderSetupRequired: mode === "setup", storefrontToken: "synthetic-order-token" } });
  });
  await page.goto("/pricing-document#off");
  await expect(page.getByText("합성 수락 견적", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "문서 수락 요청" })).toHaveCount(0);
  await page.goto("/pricing-document#one");
  const button = page.getByRole("button", { name: "문서 수락 요청", exact: true });
  await expect(button).toBeDisabled(); expect(inputs).toHaveLength(0);
  await page.getByRole("checkbox").check(); await button.click();
  await expect(page.getByRole("status")).toContainText("합성 응답 유실");
  await page.getByRole("button", { name: "수락 다시 시도", exact: true }).click();
  await expect(page.getByRole("link", { name: "주문 화면 열기" })).toHaveAttribute("href", "/store#synthetic-order-token");
  expect(inputs).toHaveLength(2); expect(inputs[0]).toEqual(inputs[1]);
  for (const state of ["review", "setup"]) {
    mode = state; await page.goto(`/pricing-document#${state}`);
    await page.getByRole("checkbox").check(); await button.click();
    await expect(page.getByRole("status")).toContainText(state === "review" ? "확인이 필요한 요청" : "주문 설정");
    await expect(page.getByRole("link", { name: "주문 화면 열기" })).toHaveCount(0);
    expect(inputs.at(-1)!.idempotencyKey).not.toBe(inputs[0].idempotencyKey);
    await page.screenshot({ path: info.outputPath(`acceptance-${state}-${width}.png`), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
  }
  await page.evaluate(() => { location.hash = "revoked"; });
  await expect(page.getByRole("status")).toContainText("공유 문서를 사용할 수 없습니다.");
  await expect(page.getByRole("region", { name: "문서 수락" })).toHaveCount(0);
});

for (const width of [1440, 390]) test(`CX-70 switches public document views at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 740 });
  let enabled = true, expired = false, member = false, catalogReads = 0;
  const itemKey = "a".repeat(32), productId = "00000000-0000-4000-8000-000000000001";
  const cart = [{ key: itemKey, quantity: 3 }];
  const signedToken = `${productId}.${"a".repeat(32)}.${"b".repeat(64)}`;
  await page.route("**/api/pricing-documents/public", route => route.fulfill({ json: {
    expiresAt: "2099-12-31T15:00:00Z",
    document: {
      title: "합성 주문 단가표", companyName: "합성 유통", kind: "sheet", layout: "cards", theme: "green",
      display: { columns: 2, info: [], productWidth: 65, promoLayout: "table", priceIncludesTax: false },
      validUntil: "2099-12-31", publishedAt: "2026-11-16T00:00:00Z", version: 1, expired,
      lines: [{ displayName: "합성 새우", spec: "1kg", unit: "봉", brand: "", price: expired ? null : 29700, badge: "" }],
    },
    orderEntry: { available: !expired, member, ...(enabled ? { shopping: true, cartScope: "cx70-fixture", itemKeys: [expired ? null : itemKey] } : {}) },
    orderFooter: { status: "available", items: [{ key: "delivery_weekdays", label: "배송 요일", value: "화·목 배송" }] },
  } }));
  await page.goto("/pricing-document#cx70");
  const firstOrder = page.getByRole("region", { name: "받은 단가표 주문 요약" });
  await expect(firstOrder).toContainText("합성 새우 29,700원");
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

  await tabs.getByRole("button", { name: "문서 이미지" }).click();
  const image = page.getByRole("img", { name: "A4 문서 1쪽" });
  await expect(image).toHaveAttribute("src", /^data:image\/png;base64,/, { timeout: 25000 });
  const saveImage = page.getByRole("button", { name: "1쪽 PNG 저장", exact: true });
  await expect(saveImage).toBeVisible();
  expect((await saveImage.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const imageSource = await image.getAttribute("src");
  const pendingDownload = page.waitForEvent("download");
  await saveImage.click();
  const downloaded = await pendingDownload;
  expect(downloaded.suggestedFilename()).toBe("document-v1-1.png");
  const artifactDir = "test-results/readonly-pg17/cx70-download";
  await mkdir(artifactDir, { recursive: true });
  const filePath = `${artifactDir}/document-${width}.png`;
  await downloaded.saveAs(filePath);
  expect(await readFile(filePath)).toEqual(Buffer.from(imageSource!.split(",")[1], "base64"));
  await page.screenshot({ path: `${artifactDir}/screen-${width}.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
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
      cart: [{ productId, promotionId: null, quantity: 3 }] } : { intent: "synthetic.cx70", next: "kakao" } });
  });
  await page.route("**/api/pricing-documents/shopping-cart", route => {
    expect(member).toBe(true);
    expect(route.request().postDataJSON()).toEqual({ token: "cx70" });
    return route.fulfill({ json: { quantities: { [itemKey]: 3 } } });
  });
  await page.route(url => url.pathname === "/store/activate", route => route.fulfill({ body: "<h1>합성 가입</h1>", contentType: "text/html; charset=utf-8" }));
  await start.click();
  await expect(page).toHaveURL(/\/store\/activate#synthetic\.cx70$/);
  member = true;
  await page.goto("/pricing-document?continueOrder=1#cx70");
  await expect(page).toHaveURL(/\/pricing-document\?view=cart#cx70$/);
  const savedCart = page.getByRole("region", { name: "장바구니" });
  await expect(savedCart).toContainText("합성 새우");
  await expect(savedCart).toContainText("3개");
  expect(await page.evaluate(() => localStorage.getItem("maju:public-cart:cx70-fixture"))).toBeNull();
  await page.reload();
  await expect(savedCart).toContainText("3개");
  await page.screenshot({ path: info.outputPath(`cx70-cart-${width}.png`) });
  await page.goto("/pricing-document#cx70");
  await tabs.getByRole("button", { name: "전체 상품", exact: true }).click();
  await expect(page.getByText("가입 후 상품", { exact: true }).filter({ visible: true })).toBeVisible();
  expect(catalogReads).toBe(1);
  await page.screenshot({ path: info.outputPath(`cx70-catalog-member-${width}.png`) });
  expired = true;
  await page.reload();
  const notice = page.getByRole("region", { name: "기간 지난 단가표" });
  await expect(notice).toContainText("새 단가표를 받으세요");
  await expect(notice.getByRole("link", { name: "받은 단가표로 돌아가기" })).toHaveAttribute("href", "/store?view=home");
  await expect(page.getByRole("button", { name: "주문 기간 종료" })).toBeDisabled();
  await expect(page.getByText("29,700원", { exact: true })).toHaveCount(0);
  await tabs.getByRole("button", { name: "문서 이미지", exact: true }).click();
  await expect(image).toHaveAttribute("src", /^data:image\/png;base64,/, { timeout: 25000 });
  await expect(page.getByRole("button", { name: /쪽 PNG 저장/ })).toHaveCount(0);
  await writeFile(`${artifactDir}/expired-${width}.png`, Buffer.from((await image.getAttribute("src"))!.split(",")[1], "base64"));

  enabled = false;
  expired = false;
  member = false;
  await page.reload();
  await expect(page.getByRole("button", { name: "이 단가로 주문 시작", exact: true })).toBeVisible();
  await expect(tabs).toHaveCount(0);
  await expect(page.getByRole("button", { name: /쪽 PNG 저장/ })).toHaveCount(0);
});

test("CX-70 saves the selected page from a multi-page public A4 document", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route("**/api/pricing-documents/public", route => route.fulfill({ json: {
    expiresAt: "2099-12-31T15:00:00Z",
    document: { title: "합성 여러 쪽 단가표", companyName: "합성 유통", kind: "sheet", layout: "table", theme: "blue",
      contact: "", recipient: "", footer: "", expired: false, version: 2, validUntil: "2099-12-31", publishedAt: "2026-11-20T00:00:00Z",
      display: { columns: 1, info: [], productWidth: 65, promoLayout: "table", priceIncludesTax: false },
      lines: Array.from({ length: 80 }, (_, index) => ({ displayName: "합성 품목 " + (index + 1), spec: "1kg", unit: "봉", brand: "", taxType: "exempt", price: 1000 + index, badge: "" })) },
    orderEntry: { available: false, shopping: true, itemKeys: [], cartScope: "cx70-multipage" },
  } }));
  await page.goto("/pricing-document#cx70-multipage");
  await page.getByRole("navigation", { name: "공개 문서 보기" }).getByRole("button", { name: "문서 이미지", exact: true }).click();
  const secondImage = page.getByRole("img", { name: "A4 문서 2쪽", exact: true });
  await expect(secondImage).toHaveAttribute("src", /^data:image\/png;base64,/, { timeout: 60000 });
  const source = await secondImage.getAttribute("src");
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "2쪽 PNG 저장", exact: true }).click();
  const saved = await pending;
  expect(saved.suggestedFilename()).toBe("document-v2-2.png");
  await mkdir("test-results/readonly-pg17/cx70-download", { recursive: true });
  const path = "test-results/readonly-pg17/cx70-download/second-page.png";
  await saved.saveAs(path);
  expect(await readFile(path)).toEqual(Buffer.from(source!.split(",")[1], "base64"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
});
