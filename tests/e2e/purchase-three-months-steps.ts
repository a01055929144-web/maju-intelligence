import { expect, test, type Page } from "@playwright/test";
import { summarizePurchaseHistory, type PurchaseHistoryRow } from "../../domains/pricing/purchase-receipt";
import type { PurchaseDateRow } from "../../domains/pricing/purchase-cost-date";
async function purchaseUpload(page: Page, options: { recovery?: boolean; pendingReturn?: boolean; count?: number; currentDate?: string; supported?: boolean; multipleSuppliers?: boolean; linkedSupplierConflict?: boolean; newProducts?: boolean; failFirstSave?: boolean; failFirstLink?: boolean; alreadyLinked?: boolean; unresolvedMapping?: boolean; undatedCurrent?: boolean; loseFirstResponse?: boolean; failFirstSaveThenReload?: boolean; newerLatestBatch?: boolean; mixed?: boolean; historyOnlyDefault?: boolean; blankUnit?: boolean } = {}) {
  const companyId = "00000000-0000-4000-8000-000000000001";
  const reads: Array<{ priceDate?: string | null; cost?: number }> = [];
  const products = Array.from({ length: options.mixed ? 5 : options.linkedSupplierConflict ? 2 : options.count || 1 }, (_, index) => ({ id: `20000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    code: options.linkedSupplierConflict ? `ERP-${index ? "B" : "A"}` : `ERP-${index + 1}`, name: options.linkedSupplierConflict ? "합성 상품" : index ? `합성 상품 ${index + 1}` : "합성 상품", spec: options.mixed ? ["1kg", "500g", "2kg", "1kg", "750ml"][index] : "1kg", unit: options.blankUnit ? "" : options.mixed ? ["봉", "EA", "BOX", "봉", "병"][index] : "봉", cost: 100, priceDate: options.undatedCurrent ? undefined : options.currentDate || "2026-11-05" })).flatMap(product => options.multipleSuppliers ? [
      { ...product, supplierName: "A매입처", supplierProductId: "40000000-0000-4000-8000-000000000001", supplierRawCost: 100 },
      { ...product, supplierName: "B매입처", supplierProductId: "40000000-0000-4000-8000-000000000002", supplierRawCost: 100 }
    ] : [product]);
  const registration = { imports: 0, standards: 0 };
  const catalogImports: Array<{ supplierName: string; products: Array<Record<string, unknown>> }> = [];
  const pricingCommands: unknown[] = [];
  let historyRows: PurchaseHistoryRow[] = [];
  let beforePrices: typeof products | null = null;
  const dateWrites: Array<{ action: string; batchId: string; rows: PurchaseDateRow[] }> = [];
  const writes: Array<{ changes: Array<{ cost: number; priceDate: string }> }> = [];
  const receipts: Array<{ lines: Array<{ rawCost: number; purchaseDate: string; rowNumber: number }> }> = [];
  let linkAttempts = 0;
  let linkSaved = false;
  const recoveryId = "70000000-0000-4000-8000-000000000001";
  let recoveryRows: Array<Record<string, unknown>> = options.pendingReturn ? [{
    id: recoveryId,
    sourceFileName: "합성-기존미저장.csv",
    sourceSheetName: "",
    sourceHeaders: ["ERP 코드", "품목", "규격", "단위", "매입처", "구매일", "단가", "수량", "부가세"],
    sourceRowNumber: 2,
    rawValues: ["RETURN-1", "미연결 반품", "1kg", "봉", "", "2026-11-07", "150", "-48", "0"],
    errorColumns: [],
    reasons: ["미연결 반품 · 기존 상품 연결 필요"],
    status: "pending",
    createdAt: "2026-12-11T00:00:00Z",
  }] : [];
  await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } });
  await page.route("**/api/price-sheets/excluded-codes*", route => route.fulfill({ json: { codes: [] } }));
  await page.route("**/api/price-sheets/costs*", route => {
    if (route.request().method() === "POST") {
      writes.push(route.request().postDataJSON());
      return route.fulfill({ json: { status: "applied", batchId: "30000000-0000-4000-8000-000000000001" } });
    }
    const visibleProducts = !registration.standards && options.newProducts ? [] : !registration.standards && options.mixed ? products.slice(0, 4) : products;
    const linkedProducts = options.linkedSupplierConflict ? visibleProducts.map((product, index) => ({ ...product, id: visibleProducts[0].id,
      supplierName: index ? "B매입처" : "A매입처", supplierProductId: `40000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, supplierRawCost: 100
    })) : visibleProducts.map(product => ({ ...product, supplierName: "합성 매입처", supplierProductId: "40000000-0000-4000-8000-000000000001" }));
    const current = (linkSaved ? linkedProducts : visibleProducts)[0];
    if (current) reads.push({ priceDate: current.priceDate, cost: current.cost });
    return route.fulfill({ json: { products: linkSaved ? linkedProducts : visibleProducts, changes: [], suppliers: [], batchEnabled: true, purchaseDateEnabled: options.supported !== false, latestBatch: null } });
  });
  let dateBatch: { id: string; status: string; recalcRunId: string | null; rowCount: number; historyOnlyProductCount: number; sourceFileName?: string; receiptDate?: string } | null = null;
  await page.route("**/api/price-sheets/costs/date-batches*", route => {
    if (options.supported === false) return route.fulfill({ status: 404, json: {} });
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      if (body.action === "save-recovery") {
        recoveryRows = body.recoveryRows.map((row: Record<string, unknown>) => ({ ...row, id: recoveryId, status: "pending", createdAt: "2026-12-11T00:00:00Z" }));
        return route.fulfill({ json: { rows: recoveryRows } });
      }
      if (body.action === "resolve-recovery") { recoveryRows = []; return route.fulfill({ json: { resolved: 1 } }); }
      dateWrites.push(body);
      if ((options.failFirstSave || options.failFirstSaveThenReload) && dateWrites.length === 1) return route.fulfill({ status: 409, json: { message: "합성 원자 저장 실패" } });
      const groups = new Map<string, PurchaseDateRow[]>();
      for (const row of (body.rows || []) as PurchaseDateRow[]) { const group = groups.get(row.productId) || []; group.push(row); groups.set(row.productId, group); }
      const historyOnlyProductCount = Array.from(groups.values()).filter(group => {
        const latest = group.map(row => row.priceDate).sort().at(-1)!;
        const chosen = group.find(row => row.priceDate === latest && row.priceSelected);
        return !chosen || (options.currentDate && latest < options.currentDate) || (options.undatedCurrent && !chosen.replaceUndatedCurrent);
      }).length;
      if (options.mixed || options.blankUnit || options.newProducts || options.recovery || options.currentDate) {
        if (body.action === "save") {
          beforePrices = structuredClone(products);
          for (const [id, group] of Array.from(groups)) {
            const latest = group.map(row => row.priceDate).sort().at(-1)!;
            const chosen = group.find(row => row.priceDate === latest && row.priceSelected);
            const product = products.find(item => item.id === id);
            if (chosen && product) { product.cost = chosen.cost; product.priceDate = chosen.priceDate; }
          }
          historyRows = body.rows.map((row: PurchaseDateRow) => ({ id: `60000000-0000-4000-8000-${String(row.selectedSourceRowNumber).padStart(12, "0")}`,
            product_catalog_id: row.productId, receipt_date: row.priceDate, line_key: row.lineKey, product_name: row.productName, spec: row.spec, unit: row.unit,
            supplier_name: row.supplierName, quantity: row.quantity ?? null, unit_cost_ex_vat: row.cost, total_amount: row.totalAmount, correctable: true, correctionRevision: 0 }));
        } else if (body.action === "restore" && beforePrices) {
          products.forEach((product, index) => Object.assign(product, beforePrices![index])); historyRows = [];
        }
      }
      dateBatch = { id: body.batchId, status: body.action === "restore" ? "restored" : "completed", recalcRunId: null, rowCount: body.rows?.length || 0, historyOnlyProductCount, sourceFileName: body.fileName, receiptDate: body.receiptDate };
      if (options.loseFirstResponse && dateWrites.length === 1) return route.abort("failed");
      return route.fulfill({ json: { batchId: body.batchId, status: dateBatch.status, recalcRunId: null, rowCount: dateBatch.rowCount, historyOnlyProductCount } });
    }
    const params = new URL(route.request().url()).searchParams;
    if (params.get("recovery") === "pending") return route.fulfill({ json: { enabled: options.recovery === true, rows: recoveryRows } });
    if (params.has("batchId")) return route.fulfill({ json: { enabled: true, batch: dateBatch } });
    return route.fulfill({ json: { enabled: true, historyOnlyDefaultEnabled: options.historyOnlyDefault === true, maxRows: 5000, latestBatch: options.newerLatestBatch && dateBatch ? { ...dateBatch, id: "50000000-0000-4000-8000-000000000099", rowCount: 99 } : dateBatch, undatedPrices: options.undatedCurrent ? [{ productId: products[0].id, cost: 100 }] : [] } });
  });
  await page.route(/\/api\/price-sheets(?:\?|$)/, route => {
    if (route.request().method() === "POST") pricingCommands.push(route.request().postDataJSON());
    return route.fulfill({ json: { groups: [], categories: [], items: [], defaultMargin: 0, defaultRounding: 10, pendingCount: 0, total: 0, page: 1, pageSize: 50 } });
  });
  await page.route("**/api/price-sheets/receipts*", route => {
    if (route.request().method() === "POST") receipts.push(route.request().postDataJSON());
    if ((options.mixed || options.blankUnit || options.newProducts || options.recovery) && route.request().method() === "GET") {
      const params = new URL(route.request().url()).searchParams;
      const rows = params.has("productId") ? historyRows.filter(row => row.product_catalog_id === params.get("productId")) : historyRows;
      return route.fulfill({ json: params.has("summary") ? { summary: summarizePurchaseHistory(rows), canCorrect: true } : { rows, hasMore: false, canCorrect: true } });
    }
    return route.fulfill({ json: { summary: [], saved: receipts.at(-1)?.lines.length || 0 } });
  });
  await page.route("**/api/pricing-documents*", route => route.fulfill({ json: { result: { items: [], total: 0 }, manager: true } }));
  await page.route("**/api/price-sheets/links", route => {
    linkAttempts++;
    if (options.failFirstLink && linkAttempts === 1) return route.fulfill({ status: 503, json: { attempted: 1, linked: 0, retryable: true, message: "합성 연결 시간 초과" } });
    linkSaved = true;
    return route.fulfill({ json: { attempted: 1, linked: 1, retryable: false } });
  });
  await page.route("**/api/product-catalog/imports", route => {
    if (!options.newProducts && !options.mixed) throw new Error("No new product may be created in date UI checks");
    const body = route.request().postDataJSON();
    const supplierProductId = "40000000-0000-4000-8000-000000000001";
    if (body.action === "save-import") {
      registration.imports++;
      catalogImports.push({ supplierName: body.supplierName, products: body.products });
      return route.fulfill({ json: { unmatchedSupplierProductIds: options.alreadyLinked ? [] : [supplierProductId], productMappings: options.alreadyLinked ? [{ supplierProductId, productCatalogId: products[0].id }] : [], supplierProductMappings: [{ sourceFingerprint: body.products[0].sourceFingerprint, supplierProductId }] } });
    }
    if (body.action === "create-dated-standards") {
      registration.standards++;
      if (options.mixed) products[4].cost = 0;
      return route.fulfill({ json: { createdCount: 1, categorySuggestedCount: 0,
        productMappings: options.unresolvedMapping ? [] : [{ supplierProductId, productCatalogId: products[options.mixed ? 4 : 0].id }],
        unresolvedSupplierProductIds: options.unresolvedMapping ? [supplierProductId] : [] } });
    }
    throw new Error("Unexpected registration action");
  });
  await page.goto(`/revenue/pricing?companyId=${companyId}`);
  await expect(page.getByRole("button", { name: "① 엑셀 올리기", exact: true })).toBeVisible();
  return { products, reads, writes, receipts, dateWrites, registration, catalogImports, pricingCommands,
    savedHistory: () => historyRows, registeredSuppliers: () => new Set(catalogImports.map(item => item.supplierName)).size };
}

async function saveReviewButton(page: Page, count: number) {
  await expect(page.locator("#purchase-save-counts")).toContainText(`저장 ${count}건`);
  return page.getByRole("button", { name: "③ 저장 전 확인", exact: true });
}

async function selectPurchaseCsv(page: Page, text: string) {
  await expect(page.getByRole("button", { name: "① 엑셀 올리기", exact: true })).toBeEnabled();
  await page.locator('input[type="file"]').setInputFiles({ name: "합성-구매일.csv", mimeType: "text/csv", buffer: Buffer.from(text, "utf8") });
}

async function confirmPurchasePriceJumps(page: Page) {
  const confirmations = page.getByRole("region", { name: "급변 매입가 확인", exact: true }).getByRole("button", { name: "맞음", exact: true });
  while (await confirmations.count()) await confirmations.first().click();
}
export async function uploadThreeMonths(page: Page, width: number) {
  test.setTimeout(240000);
  await page.setViewportSize({ width, height: 900 });
  const { dateWrites, reads, products } = await purchaseUpload(page, { count: 2, currentDate: "2026-09-30" });
  for (const month of [10, 11, 12]) {
    const start = dateWrites.length;
    const price = 100 + 2 * month;
    const rows = [[1, 2, price], [1, 1, price + 1], [1, 1, 0], [1, 0, price], [1, 1, price + 2], [1, 1, price + 3]];
    const count = [2556, 2500, 2501][month - 10];
    for (let j = 6; j < count; j++) rows.push([j < 2500 ? 2 : 4, 1, price + 4]);
    await selectPurchaseCsv(page, ["거래처명,날짜,물품코드,품목명,규격,단위,수량,단가,금액,세액,구분",
      ...rows.map(([day, qty, cost], i) => `합성 매입처,2026.${month}.0${day},${i < 4 ? "ERP-1,합성 상품" : "ERP-2,합성 상품 2"},1kg,봉,${qty},${cost ? cost + 0.125 : 0},${qty * (cost ? cost + 0.125 : 0)},0,면세`),
    ].join("\n"));
    const align = page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ });
    await expect(align).toBeEnabled();
    const choices = page.getByRole("region", { name: "상이 단가 선택", exact: true });
    if (month === 11) await choices.getByRole("button", { name: /^원본 3행/ }).click();
    await align.click();
    await (await saveReviewButton(page, 2)).click();
    const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
    await confirmPurchasePriceJumps(page);
    await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
    const batchCount = month === 11 ? 1 : 2;
    await expect.poll(() => dateWrites.length, { timeout: 33000 }).toBe(start + batchCount);
    for (const [row, reason] of [[4, "단가 0원"], [5, "수량 0"]] as const) {
      await expect(page.getByRole("status").filter({ hasText: `원본 거래 ${count}행 저장` })).toContainText(`${row}행 합성 상품: ${reason}`);
    }
    const part = dateWrites.slice(start);
    const saved = part.flatMap(batch => batch.rows);
    expect(part.every(batch => batch.rows.length <= 2500)).toBe(true);
    expect(new Set(saved.map(row => row.selectedSourceRowNumber)).size).toBe(count);
    expect(saved).toHaveLength(count);
    const selected = saved.filter(r => r.priceSelected);
    expect(selected.filter(r => r.selectedSourceRowNumber <= 5).map(r => r.selectedSourceRowNumber)).toEqual([month === 11 ? 3 : 2]);
    expect(selected.slice(-1)).toMatchObject([{ priceDate: `2026-${month}-0${month === 11 ? 2 : 4}`, unitPrice: price + 4.13 }]);
    expect(saved.filter(r => !r.priceSelected && r.selectedSourceRowNumber <= 5).map(r => r.selectedSourceRowNumber).sort()).toEqual([month === 11 ? 2 : 3, 4, 5]);
    const before = reads.length;
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByRole("textbox", { name: "합성 상품 품목명", exact: true }).first()).toBeAttached({ timeout: 35_000 });
    await expect.poll(() => reads.length).toBeGreaterThan(before);
    expect(reads.at(-1)).toEqual({ priceDate: `2026-${month}-01`, cost: price + (month === 11 ? 1 : 0) + 0.13 });
    console.info("monthly", width, month, saved.length, part.length, reads.at(-1)?.cost);
  }
  return products[0];
}
