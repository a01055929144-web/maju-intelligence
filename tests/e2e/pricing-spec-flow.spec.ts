import { selectReviewPrices } from "./pricing-review-fixture";
import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { expect, test } from "@playwright/test";
import { documentDisplayPrice, lineFromCatalog, parseDocument, type DocumentContent } from "../../domains/pricing/document";
import { publicDocumentOutput } from "../../domains/pricing/document-share";
// CC-14: 휴대폰(≤640px)에서는 초안 저장이 더보기 메뉴 안에 있다.
async function saveDraft(page: import("@playwright/test").Page) {
  if ((page.viewportSize()?.width ?? 1440) <= 640) {
    await page.getByRole("button", { name: "더보기", exact: true }).click();
    await page.getByRole("menuitem", { name: "초안 저장", exact: true }).click();
  } else await page.getByRole("button", { name: "초안 저장", exact: true }).click();
}
async function openPreviewPrint(page: import("@playwright/test").Page) {
  if ((page.viewportSize()?.width ?? 1440) <= 640) {
    await page.getByRole("button", { name: "더보기", exact: true }).click();
    await page.getByRole("menuitem", { name: "미리보기·인쇄", exact: true }).click();
  } else await page.getByRole("button", { name: "미리보기·인쇄", exact: true }).click();
}

test("published version list hides and restores old versions per document", async ({ page }) => {
  const companyId = "00000000-0000-4000-8000-000000000001";
  const documentA = "10000000-0000-4000-8000-000000000001";
  const documentB = "10000000-0000-4000-8000-000000000002";
  const content = (title: string): DocumentContent => ({ kind: "sheet", title, companyName: "합성 유통", contact: "", recipient: "", footer: "", validUntil: "2099-12-31", theme: "blue", layout: "table", showPrice: true, showBrand: true, showSpec: true, lines: [] });
  const draft = (id: string, title: string) => ({ id, revision: 1, content: content(title), updatedAt: "2026-12-11T00:00:00Z", recalculation: { publishedAt: "2026-12-11T00:00:00Z", needsRecalculation: false, changedProductCount: 0 } });
  const versions = (id: string, title: string) => [3, 2, 1].map(version => ({ id: `${id.slice(0, -1)}${version}`, documentId: id, version, revision: 1, content: content(title), publishedAt: `2026-12-0${version}T00:00:00Z`, unavailablePromotions: [], promotionStock: {} }));

  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/price-sheets/folder-order*", route => route.fulfill({ json: { categories: [] } }));
  await page.route("**/api/pricing-documents/catalog-index*", route => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/pricing-documents*", async route => {
    const request = route.request(), url = new URL(request.url());
    const action = url.searchParams.get("action") || "list";
    const id = url.searchParams.get("id") || documentA;
    let result: unknown = [];
    if (action === "list") result = { items: [draft(documentA, "합성 문서 A"), draft(documentB, "합성 문서 B")], total: 2 };
    if (action === "profile") result = { revision: 0, content: { companyName: "합성 유통", businessType: "", contact: "", footer: "" } };
    if (action === "catalog") result = { items: [], total: 0 };
    if (action === "versions") result = versions(id, id === documentA ? "합성 문서 A" : "합성 문서 B");
    await route.fulfill({ json: { result, manager: true } });
  });
  await page.goto("/revenue/pricing/documents");
  await page.getByRole("button", { name: "합성 문서 A", exact: true }).click();

  const latest = page.getByRole("group", { name: "최신 버전 3", exact: true });
  await expect(latest.getByRole("button", { name: /버전 3 미리보기/ })).toBeVisible();
  await expect(latest.getByRole("button", { name: "목록에서 숨기기", exact: true })).toHaveCount(0);
  await page.getByText("이전 버전 (2)", { exact: true }).click();
  await page.getByRole("group", { name: "이전 버전 1", exact: true }).getByRole("button", { name: "목록에서 숨기기", exact: true }).click();
  await expect(page.getByText("이전 버전 (1)", { exact: true })).toBeVisible();
  await expect(page.getByText("숨긴 버전 복원 (1)", { exact: true })).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "합성 문서 A", exact: true }).click();
  await expect(page.getByText("숨긴 버전 복원 (1)", { exact: true })).toBeVisible();
  expect(JSON.parse((await page.evaluate(key => localStorage.getItem(key), `maju:pricing-document-hidden-versions:${companyId}:${documentA}`))!)).toEqual([documentA]);

  await page.getByRole("button", { name: "← 문서 목록", exact: true }).click();
  await page.getByRole("button", { name: "합성 문서 B", exact: true }).click();
  await expect(page.getByText("이전 버전 (2)", { exact: true })).toBeVisible();
  await expect(page.getByText(/숨긴 버전 복원/)).toHaveCount(0);

  await page.getByRole("button", { name: "← 문서 목록", exact: true }).click();
  await page.getByRole("button", { name: "합성 문서 A", exact: true }).click();
  await page.getByText("숨긴 버전 복원 (1)", { exact: true }).click();
  await page.getByRole("group", { name: "숨긴 버전 1", exact: true }).getByRole("button", { name: "복원", exact: true }).click();
  await expect(page.getByText("이전 버전 (2)", { exact: true })).toBeVisible();
  await expect(page.getByText(/숨긴 버전 복원/)).toHaveCount(0);
});

for (const width of [1440, 390]) for (const kind of ["sheet", "quote"] as const) test(`lead ${kind} entry completes drafting and publication without sending at ${width}px`, async ({ page }, info) => {
  page.setDefaultTimeout(15_000);
  const leadId = "20000000-0000-4000-8000-000000000001";
  const product = { id: "30000000-0000-4000-8000-000000000001", name: "합성 진입 품목", displayName: "합성 진입 품목", productCode: "ENTRY-1", brand: "", spec: "18L", unit: "통", price: 1000, taxType: "exempt" };
  let content: DocumentContent | undefined, documentId = "", revision = 0, published = false, profileRead = false;
  const writes: string[] = [];
  const draft = () => ({ id: documentId, revision, content, updatedAt: "2026-11-06T00:00:00Z" });
  const version = () => ({ id: "40000000-0000-4000-8000-000000000001", documentId, version: 1, revision, content, publishedAt: "2026-11-06T00:00:00Z", unavailablePromotions: [], promotionStock: {} });
  await page.setViewportSize({ width, height: 900 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/pricing-store-links*", route => { writes.push("FORBIDDEN-store-link"); return route.fulfill({ status: 500, json: {} }); });
  await page.route(/\/api\/pricing-documents(?:\/catalog-index)?(?:\?.*)?$/, async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.pathname.endsWith("/catalog-index")) return route.fulfill({ json: { items: [product] } });
    const body = request.method() === "POST" ? request.postDataJSON() : {};
    const action = body.action || url.searchParams.get("action") || "list";
    let result: unknown = [];
    if (action === "list") result = { items: content ? [draft()] : [], total: content ? 1 : 0 };
    if (action === "profile") { profileRead = true; result = { revision: 0, content: { companyName: "합성 유통", contact: "", footer: "" } }; }
    if (action === "catalog") result = { items: [product], total: 1 };
    if (action === "versions") result = published ? [version()] : [];
    if (request.method() === "POST") {
      writes.push(action);
      expect(["save", "publish"]).toContain(action);
      if (action === "save") { content = body.content; documentId = body.id; revision++; result = draft(); }
      if (action === "publish") { published = true; result = version(); }
    }
    return route.fulfill({ json: { result, manager: true } });
  });
  await page.goto(`/revenue/pricing/documents?start=${kind}&leadId=${leadId}`);
  const gallery = page.getByRole("dialog", { name: "새 문서 시작", exact: true });
  await expect(gallery.getByRole("heading", { name: kind === "sheet" ? "새 단가표 만들기" : "새 견적서 만들기", exact: true })).toBeVisible();
  await expect.poll(() => profileRead).toBe(true);
  await gallery.getByRole("button", { name: new RegExp(`빈 ${kind === "sheet" ? "단가표" : "견적서"}로 시작`) }).click();
  const context = page.getByRole("complementary", { name: "리드 문서 작성 문맥", exact: true });
  await expect(context).toContainText("테스트 매장 01");
  await page.getByRole("button", { name: /합성 진입 품목.*담기/ }).click();
  await saveDraft(page);
  await expect(page.getByRole("status")).toContainText("초안을 저장했습니다");
  expect(content?.kind).toBe(kind); expect(content?.recipient).toBe("테스트 매장 01"); expect(content?.lines).toHaveLength(1);
  await selectReviewPrices(page, [product]);
  await page.getByRole("button", { name: "판매가 버전 확정", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("작성·게시만 완료됐으며 리드에게 전달하지 않았습니다");
  expect(writes).toEqual(["save", "publish"]);
  const back = page.getByRole("link", { name: "리드 상세로 돌아가기", exact: true });
  await expect(back).toHaveAttribute("href", `/leads/${leadId}`);
  expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
  await page.screenshot({ path: info.outputPath(`lead-${kind}-entry-${width}.png`), fullPage: true });
  await back.click(); await expect(page).toHaveURL(new RegExp(`/leads/${leadId}$`));
});

for (const width of [1440, 390]) test(`public order link shows published spec at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.route("**/api/storefront", route => route.fulfill({ json: {
    store: { title: "합성 공개 단가표", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "합성 주소", version: 2, validUntil: "2099-12-31", priceAvailable: true, canOrder: false, deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0,1,2,3,4,5,6] }, nextDeliveryDate: null, selectedDeliveryDate: "2099-01-01", notice: "", marketPriceNotice: "", policy: { weekdays: [], holidays: [], cutoffDaysBefore: 1, cutoffTime: "22:00", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 }, lines: [{ key: "product", productId: "product", promotionId: null, name: "합성 미림", brand: "", spec: "18L", unit: "통", badge: "", taxType: "exempt", unitPrice: 1000, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null }] },
    orders: [], preferences: [], historyPage: 1, historyHasMore: false,
  } }));
  await page.goto("/store#synthetic-spec-link");
  await page.getByRole("button", { name: "주문하기", exact: true }).click();
  await expect(page.getByText("18L · 통", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "원가관리", exact: true })).toHaveCount(0);
  const mobileMenu = page.getByRole("navigation", { name: "매장 메뉴" });
  if (width === 390) {
    await expect(mobileMenu).toBeVisible();
    expect(await page.getByRole("list", { name: "주문 품목" }).evaluate(list => getComputedStyle(list).gridTemplateColumns.split(" ").length)).toBe(1);
  } else {
    await expect(mobileMenu).toBeHidden();
    await expect(page.getByRole("table").getByRole("columnheader", { name: /규격/ })).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
});

for (const width of [1440, 390]) for (const kind of ["sheet", "quote"] as const) {
  test(`${kind} specs preserve published snapshots at ${width}px`, async ({ page }, info) => {
    const id = "10000000-0000-4000-8000-000000000001";
    const product = { id: "20000000-0000-4000-8000-000000000001", name: "합성 미림", displayName: "합성 미림", brand: "", spec: "18L", unit: "통", price: 1000, taxType: "exempt" as const };
    const products = Array.from({ length: 16 }, (_, i) => ({ ...product, id: `20000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}` }));
    let revision = 1;
    let content: DocumentContent = { kind, title: "규격 회귀 문서", companyName: "합성 유통", contact: "", recipient: "", footer: "", validUntil: "2099-12-31", theme: "blue", layout: "table", showPrice: true, showBrand: true, showSpec: true,
      display: { columns: 2, promoLayout: kind === "sheet" ? "table" : "cards", info: [], productWidth: 65, priceIncludesTax: true, showTaxType: kind === "sheet" },
      lines: products.map((item, i) => ({ ...lineFromCatalog({ ...item, spec: " " }), displayName: `합성 품목 ${i + 1}`, taxType: i % 2 ? "taxable" as const : "exempt" as const,
        ...(i >= 14 ? { promotionId: `60000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`, badge: "행사" as const, startsOn: "2020-01-01", endsOn: "2099-12-31" } : {}) })) };
    const oldContent = structuredClone(content);
    content = { ...content, lines: content.lines.map((line, i) => ({ ...line, displayName: `수정 초안 ${i + 1}`, unit: "BOX", price: 2200, taxType: "taxable" })) };
    let failVersions = false;
    await page.addInitScript(() => { window.print = () => { document.documentElement.dataset.printCount = String(Number(document.documentElement.dataset.printCount || 0) + 1); }; });
    const draft = () => ({ id, revision, content: { ...content, lines: content.lines.map(line => ({ ...line, spec: revision === 1 ? null : line.spec })) }, updatedAt: "2026-11-05T01:00:00Z", recalculation: { publishedAt: "2026-11-05T01:00:00Z", needsRecalculation: false, changedProductCount: 0 } });
    const version = (number: number) => ({ id: `30000000-0000-4000-8000-00000000000${number}`, documentId: id, version: number, revision, publishedAt: "2026-11-05T01:00:00Z", content: number === 1 ? { ...oldContent, lines: oldContent.lines.map(line => ({ ...line, spec: null })) } : structuredClone(content), unavailablePromotions: [], promotionStock: {} });
    let published = false;
    const login = await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } });
    expect(login.ok()).toBeTruthy();
    await page.setViewportSize({ width, height: 900 });
    await page.route("**/api/pricing-documents*", async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.pathname.endsWith("/catalog-index")) return route.fulfill({ json: { items: products.map(item => ({ ...item, code: "SYNTHETIC" })) } });
      const body = request.method() === "POST" ? request.postDataJSON() : {};
      const action = body.action || url.searchParams.get("action") || "list";
      let result: unknown = [];
      if (action === "list") result = { items: [draft()], total: 1 };
      if (action === "profile") result = { revision: 0, content: { companyName: "합성", contact: "", footer: "" } };
      if (action === "catalog") result = { items: products, total: 16 };
      if (action === "versions" && failVersions) return route.fulfill({ status: 503, json: { message: "합성 게시 버전 확인 실패" } });
      if (action === "versions") result = published ? [version(2), version(1)] : [version(1)];
      if (action === "save") { content = body.content; revision++; result = draft(); }
      if (action === "publish") { published = true; result = version(2); }
      await route.fulfill({ json: { result, manager: true } });
    });
    await page.goto("/revenue/pricing/documents");
    await page.getByRole("button", { name: "규격 회귀 문서", exact: true }).click();
    await expect(page.getByText(/기존 발행본의 규격은 그대로 유지됩니다/)).toBeVisible();
    await page.getByRole("button", { name: "더보기", exact: true }).click();
    const fill = page.getByRole("menuitem", { name: "빈 규격 원장에서 채우기", exact: true });
    if (width === 390) expect((await fill.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await fill.click();
    await expect(page.getByRole("status").filter({ hasText: "원장 규격 16개" })).toBeVisible();
    await saveDraft(page);
    await expect(page.getByRole("status").filter({ hasText: "초안을 저장했습니다" })).toBeVisible();
    expect(content.lines.map(line => line.spec)).toEqual(Array(16).fill("18L"));
    expect(oldContent.lines.every(line => line.spec === " ")).toBe(true);
    await selectReviewPrices(page, products);
    await page.getByRole("button", { name: "판매가 버전 확정", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: /버전 2.*확정했습니다/ })).toBeVisible();
    await page.getByRole("button", { name: /버전 2 미리보기/ }).click();
    const dialog = page.getByRole("dialog", { name: "미리보기", exact: true });
    await expect(dialog.locator(".pricing-paper").first()).toBeVisible();
    expect(await dialog.locator(".pricing-paper").allTextContents()).toEqual(expect.arrayContaining([expect.stringContaining("18L")]));
    await expect(dialog.getByRole("heading", { name: "점주 휴대폰 화면" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
    await page.screenshot({ path: info.outputPath(`${kind}-spec-${width}.png`), fullPage: true });
    if (width === 1440) await page.pdf({ path: info.outputPath(`${kind}-spec-a4.pdf`), format: "A4", printBackground: true });
    await dialog.getByRole("button", { name: "닫기", exact: true }).click();
    await page.getByText("이전 버전 (1)", { exact: true }).click();
    await page.getByRole("button", { name: /버전 1 미리보기/ }).click();
    expect((await page.getByRole("dialog", { name: "미리보기", exact: true }).locator(".pricing-paper").allTextContents()).join("")).not.toContain("18L");
    const oldPreview = page.getByRole("dialog", { name: "미리보기", exact: true });
    const oldPaper = oldPreview.locator(".pricing-online");
    // CC-15: 과세·면세 글자는 옵션을 켠 문서(단가표)에만 16개, 기본(견적서)은 0개.
    const taxShown = kind === "sheet";
    await expect(oldPaper.locator("[data-document-tax]")).toHaveCount(taxShown ? 16 : 0);
    await expect(oldPaper.locator("[data-document-tax]").filter({ hasText: "면세" })).toHaveCount(taxShown ? 8 : 0);
    await expect(oldPaper.locator("[data-document-tax]").filter({ hasText: "과세" })).toHaveCount(taxShown ? 8 : 0);
    const downloadEvent = page.waitForEvent("download");
    await oldPreview.getByRole("button", { name: "엑셀 내려받기", exact: true }).click();
    const download = await downloadEvent;
    const workbook = XLSX.read(readFileSync((await download.path())!), { type: "buffer" });
    const exported = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[workbook.SheetNames[0]], { defval: "" });
    expect(exported).toHaveLength(16);
    expect(exported[0]).toMatchObject({ 품목명: "합성 품목 1", 규격: "", 단위: "통", 판매가: 1000, 과세: "면세" });
    expect(exported[1]).toMatchObject({ 품목명: "합성 품목 2", 규격: "", 단위: "통", 판매가: 1100, 과세: "과세" });
    expect(JSON.stringify(exported)).not.toMatch(/수정 초안|18L|2200|원가|마진/);
    const print = oldPreview.getByRole("button", { name: "PDF·인쇄", exact: true });
    expect((await print.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    failVersions = true; await print.click();
    await expect(oldPreview.getByRole("alert")).toContainText("합성 게시 버전 확인 실패");
    expect(await page.evaluate(() => Number(document.documentElement.dataset.printCount || 0))).toBe(0);
    failVersions = false; await print.click();
    await expect.poll(() => page.evaluate(() => Number(document.documentElement.dataset.printCount || 0))).toBe(1);
    await oldPreview.getByRole("button", { name: "닫기", exact: true }).click();
    // CC-14: 미리보기와 A4 인쇄를 한 버튼으로 합쳤다. 인쇄는 미리보기 창의 PDF·인쇄로만 한다.
    await openPreviewPrint(page);
    const automatic = page.getByRole("dialog", { name: "미리보기", exact: true });
    expect(await page.evaluate(() => Number(document.documentElement.dataset.printCount || 0))).toBe(1);
    await automatic.getByRole("button", { name: "PDF·인쇄", exact: true }).click();
    await expect.poll(() => page.evaluate(() => Number(document.documentElement.dataset.printCount || 0))).toBe(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
    // Reuse the selected old version for both read-only browser surfaces.
    // Responses are synthetic; no link issuance, acceptance, delivery record or order is performed.
    const oldVersion = version(1);
    const selected = { ...oldVersion, content: parseDocument(oldVersion.content) };
    let forbiddenWrites = 0;
    await page.route("**/api/pricing-document-acceptance", route => { forbiddenWrites++; return route.abort(); });
    await page.route("**/api/pricing-store-links*", route => { forbiddenWrites++; return route.abort(); });
    await page.route("**/api/pricing-documents/public", route => {
      expect(route.request().postDataJSON()).toEqual({ token: "synthetic-snapshot-document" });
      return route.fulfill({ json: { document: publicDocumentOutput(selected), expiresAt: "2099-01-01T00:00:00Z", acceptanceAvailable: false } });
    });
    await page.goto("/pricing-document#synthetic-snapshot-document");
    const shared = page.locator(".pricing-output-content");
    await expect(shared.locator("[data-document-tax]")).toHaveCount(kind === "sheet" ? 16 : 0);
    await expect(shared).toContainText("버전 1");
    await expect(shared).toContainText("1,100원");
    await expect(shared).not.toContainText("수정 초안");
    await expect(shared).not.toContainText("18L");
    await expect(shared).not.toContainText("BOX");
    await page.screenshot({ path: info.outputPath(`${kind}-snapshot-share-${width}.png`), fullPage: true });
    await page.route("**/api/storefront", route => {
      expect(route.request().method()).toBe("POST");
      expect(route.request().postDataJSON().token).toBe("synthetic-snapshot-store");
      return route.fulfill({ json: { store: { title: selected.content.title, companyName: selected.content.companyName, customerName: "합성 매장", deliveryAddress: "합성 주소", version: 1, validUntil: selected.content.validUntil, priceAvailable: true, canOrder: false, deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0,1,2,3,4,5,6] }, nextDeliveryDate: null, selectedDeliveryDate: "2099-01-01", notice: "", marketPriceNotice: "",
        policy: { weekdays: [], holidays: [], cutoffDaysBefore: 1, cutoffTime: "22:00", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 },
        lines: selected.content.lines.map(line => ({ key: `${line.productId}:${line.promotionId ?? ""}`, productId: line.productId, promotionId: line.promotionId, name: line.displayName, category: "", brand: line.brand, spec: line.spec || "", unit: line.unit, badge: line.badge, taxType: line.taxType, unitPrice: documentDisplayPrice(line.price, line.taxType, true), priceIncludesTax: true, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null })) },
        orders: [], preferences: [], historyPage: 1, historyHasMore: false } });
    });
    await page.goto("/store#synthetic-snapshot-store");
    await page.getByRole("button", { name: "주문하기", exact: true }).click();
    const productRows = width === 1440 ? page.getByRole("table").locator("tbody tr") : page.getByRole("list", { name: "주문 품목" }).getByRole("listitem");
    const exempt = productRows.filter({ has: page.getByText("합성 품목 1", { exact: true }) });
    const taxable = productRows.filter({ has: page.getByText("합성 품목 2", { exact: true }) });
    await expect(exempt).toContainText("통"); await expect(exempt).toContainText("1,000원"); await expect(exempt.getByText("면세", { exact: true })).toBeVisible();
    await expect(taxable).toContainText("1,100원"); await expect(taxable.getByText("과세 · 부가세 포함", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "후결제로 주문 신청", exact: true })).toBeDisabled();
    await expect(page.locator("main")).not.toContainText("수정 초안");
    await expect(page.locator("main")).not.toContainText("18L");
    await expect(page.locator("main")).not.toContainText("BOX");
    expect(forbiddenWrites).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
    await page.screenshot({ path: info.outputPath(`${kind}-snapshot-store-${width}.png`), fullPage: true });
  });
}
