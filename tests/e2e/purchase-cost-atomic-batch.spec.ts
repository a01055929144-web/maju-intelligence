import { expect, test, type Page } from "@playwright/test";
import { summarizePurchaseHistory, type PurchaseHistoryRow } from "../../domains/pricing/purchase-receipt";
import type { PurchaseDateRow } from "../../domains/pricing/purchase-cost-date";
import * as XLSX from "xlsx";
import { buildPurchaseTemplateCsv } from "../../application/pricing/purchase-template";
import { readFile } from "node:fs/promises";

for (const width of [1280, 390]) test(`atomic purchase cost save and restore remain available after reload at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  const companyId = "00000000-0000-4000-8000-000000000001";
  const productId = "20000000-0000-4000-8000-000000000001";
  const batchId = "30000000-0000-4000-8000-000000000001";
  let cost = 100;
  let saved = false;
  let restored = false;
  let legacyPriceCommands = 0;

  await page.request.post("/api/customer/login", {
    data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" }
  });
  await page.route("**/api/price-sheets/costs*", (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON() as { action?: string; changes?: Array<{ cost: number }> };
      if (body.action === "save-batch") {
        expect(body.changes?.[0].cost).toBe(200);
        saved = true; cost = 200;
        return route.fulfill({ json: { batchId, status: "applied", priceRunId: "run" } });
      }
      if (body.action === "restore-batch") {
        restored = true; cost = 100;
        return route.fulfill({ json: { batchId, status: "restored" } });
      }
      throw new Error("Legacy cost write should not run with atomic batch enabled");
    }
    return route.fulfill({ json: {
      batchEnabled: true, latestBatch: saved ? { id: batchId, restoredAt: restored ? "2026-11-07T00:00:00Z" : null } : null,
      products: [{ id: productId, code: "ERP-1", name: "합성 상품", spec: "1kg", unit: "봉", cost }], changes: [], suppliers: []
    } });
  });
  await page.route(/\/api\/price-sheets(?:\?|$)/, (route) => {
    if (route.request().method() === "POST") legacyPriceCommands++;
    return route.fulfill({ json: { groups: [], categories: [], items: [], defaultMargin: 0, defaultRounding: 10, pendingCount: 0, total: 0, page: 1, pageSize: 50, lastBatch: null, restored: false } });
  });
  await page.route("**/api/price-sheets/receipts*", (route) => route.fulfill({ json: { summary: [] } }));
  await page.route("**/api/pricing-documents*", (route) => route.fulfill({ json: { result: { items: [], total: 0 }, manager: true } }));

  await page.goto(`/revenue/pricing?companyId=${companyId}`);
  await page.getByRole("button", { name: "전체", exact: true }).click();
  await page.getByRole("button", { name: "수정", exact: true }).click();
  await page.getByRole("spinbutton", { name: "합성 상품 변경 후 매입가 수정" }).fill("200");
  await page.getByRole("button", { name: "③ 저장 (1건)", exact: true }).click();
  await expect(page.getByRole("button", { name: "직전 매입가·판매가 함께 되돌리기" })).toBeEnabled();

  await page.reload();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await expect(page.getByRole("button", { name: "직전 매입가·판매가 함께 되돌리기" })).toBeEnabled();
  await page.getByRole("button", { name: "직전 매입가·판매가 함께 되돌리기" }).click();
  await page.getByRole("dialog", { name: "직전 변경 되돌리기", exact: true }).getByRole("button", { name: "되돌리기", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "직전 매입가·판매가를 함께 복구했습니다" })).toBeVisible();
  expect(restored).toBe(true);
  expect(legacyPriceCommands).toBe(0);
});


// Date UI contracts use only synthetic catalog/receipt/batch responses, never an operating DB.
async function purchaseUpload(page: Page, options: { taxMaster?: boolean; recovery?: boolean; pendingReturn?: boolean; count?: number; currentDate?: string; supported?: boolean; multipleSuppliers?: boolean; linkedSupplierConflict?: boolean; newProducts?: boolean; chunkedFile?: boolean; failSecondSave?: boolean; failFirstSave?: boolean; failFirstLink?: boolean; alreadyLinked?: boolean; unresolvedMapping?: boolean; undatedCurrent?: boolean; loseFirstResponse?: boolean; failFirstSaveThenReload?: boolean; newerLatestBatch?: boolean; mixed?: boolean; historyOnlyDefault?: boolean; blankUnit?: boolean } = {}) {
  const companyId = "00000000-0000-4000-8000-000000000001";
  const products = Array.from({ length: options.mixed ? 5 : options.linkedSupplierConflict ? 2 : options.count || 1 }, (_, index) => ({ id: `20000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    code: options.linkedSupplierConflict ? `ERP-${index ? "B" : "A"}` : `ERP-${index + 1}`, name: options.linkedSupplierConflict ? "합성 상품" : index ? `합성 상품 ${index + 1}` : "합성 상품", spec: options.mixed ? ["1kg", "500g", "2kg", "1kg", "750ml"][index] : "1kg", unit: options.blankUnit ? "" : options.mixed ? ["봉", "EA", "BOX", "봉", "병"][index] : "봉", taxType: options.taxMaster ? (index ? "exempt" as const : "taxable" as const) : undefined, cost: 100, priceDate: options.undatedCurrent ? undefined : options.currentDate || "2026-11-05" })).flatMap(product => options.multipleSuppliers ? [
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
  await page.route("**/api/price-sheets/costs*", route => {
    if (route.request().method() === "POST") {
      writes.push(route.request().postDataJSON());
      return route.fulfill({ json: { status: "applied", batchId: "30000000-0000-4000-8000-000000000001" } });
    }
    const visibleProducts = !registration.standards && options.newProducts ? [] : !registration.standards && options.mixed ? products.slice(0, 4) : products;
    const linkedProducts = options.linkedSupplierConflict ? visibleProducts.map((product, index) => ({ ...product, id: visibleProducts[0].id,
      supplierName: index ? "B매입처" : "A매입처", supplierProductId: `40000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, supplierRawCost: 100
    })) : visibleProducts.map(product => ({ ...product, supplierName: "합성 매입처", supplierProductId: "40000000-0000-4000-8000-000000000001" }));
    return route.fulfill({ json: { products: linkSaved ? linkedProducts : visibleProducts, changes: [], suppliers: [], batchEnabled: true, purchaseDateEnabled: options.supported !== false, latestBatch: null } });
  });
  const completedBatches = new Map<string, NonNullable<typeof dateBatch>>();
  let dateBatch: { id: string; status: string; recalcRunId: string | null; rowCount: number; historyOnlyProductCount: number; sourceFileName?: string; receiptDate?: string } | null = null;
  await page.route("**/api/price-sheets/costs/date-batches*", async route => {
    if (options.supported === false) return route.fulfill({ status: 404, json: {} });
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      if (body.action === "save-recovery") {
        recoveryRows = body.recoveryRows.map((row: Record<string, unknown>) => ({ ...row, id: recoveryId, status: "pending", createdAt: "2026-12-11T00:00:00Z" }));
        return route.fulfill({ json: { rows: recoveryRows } });
      }
      if (body.action === "resolve-recovery") { recoveryRows = []; return route.fulfill({ json: { resolved: 1 } }); }
      dateWrites.push(body);
      if (options.failSecondSave && dateWrites.length === 2) {
        await expect(page.getByRole("status").filter({ hasText: "2/4 묶음 저장 중" }).first()).toBeVisible();
        return route.fulfill({ status: 409, json: { message: "합성 두 번째 저장 실패" } });
      }
      if ((options.failFirstSave || options.failFirstSaveThenReload) && dateWrites.length === 1) return route.fulfill({ status: 409, json: { message: "합성 원자 저장 실패" } });
      const groups = new Map<string, PurchaseDateRow[]>();
      for (const row of (body.rows || []) as PurchaseDateRow[]) { const group = groups.get(row.productId) || []; group.push(row); groups.set(row.productId, group); }
      const historyOnlyProductCount = Array.from(groups.values()).filter(group => {
        const latest = group.map(row => row.priceDate).sort().at(-1)!;
        const chosen = group.find(row => row.priceDate === latest && row.priceSelected);
        return !chosen || (options.currentDate && latest < options.currentDate) || (options.undatedCurrent && !chosen.replaceUndatedCurrent);
      }).length;
      if (options.mixed || options.blankUnit || options.newProducts || options.recovery || options.chunkedFile) {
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
      completedBatches.set(body.batchId, dateBatch);
      if (options.loseFirstResponse && dateWrites.length === 1) return route.abort("failed");
      return route.fulfill({ json: { batchId: body.batchId, status: dateBatch.status, recalcRunId: null, rowCount: dateBatch.rowCount, historyOnlyProductCount } });
    }
    const params = new URL(route.request().url()).searchParams;
    if (params.get("recovery") === "pending") return route.fulfill({ json: { enabled: options.recovery === true, rows: recoveryRows } });
    if (params.has("batchId")) return route.fulfill({ json: { enabled: true, batch: completedBatches.get(params.get("batchId")!) ?? null } });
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
  return { writes, receipts, dateWrites, registration, catalogImports, pricingCommands,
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

test("매입가 탭은 인상·인하·확인 필요를 따로 보여 준다 at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await purchaseUpload(page);
  const nav = page.getByRole("navigation", { name: "매입가 보기", exact: true });
  await expect(nav.getByRole("button", { name: "인상 0", exact: true })).toBeVisible();
  await expect(nav.getByRole("button", { name: "인하 0", exact: true })).toBeVisible();
  await expect(nav.getByRole("button", { name: "확인 필요 0", exact: true })).toBeVisible();
  await expect(nav.getByRole("button", { name: /변동 있음/ })).toHaveCount(0);
  await expect(nav.getByRole("button", { name: "전체", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("새 상품 필수 빈 칸에서 단위를 빠르게 고르거나 대문자로 입력한다 at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await purchaseUpload(page, { newProducts: true });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nNEW-1,새 합성 상품,1kg,,2026-11-07,150\n");
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();

  await page.getByRole("button", { name: "필수 빈 칸 1개", exact: true }).click();
  for (const unit of ["EA", "KG", "BOX", "PACK"]) await expect(page.getByRole("button", { name: unit, exact: true })).toBeVisible();
  const unit = page.getByLabel("1행 단위", { exact: true });
  await unit.fill("box");
  await expect(unit).toHaveValue("BOX");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const width of [1440, 390]) test(`purchase XLSX excludes return rows before matching and saving at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const { dateWrites, registration } = await purchaseUpload(page);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ["일자-No.", "거래처명", "품목명(규격)", "수량", "단가", "공급가액", "부가세", "합계"],
    ["2026/11/07 -1", "합성 매입처", "합성 상품 [1kg] [봉]", 2, 120, 240, 0, 240],
    ["2026/11/07 -2", "합성 매입처", "합성 상품 [1kg] [봉]", -1, 145, -145, 0, -145],
    ["2026/11/07 -3", "다른 합성 매입처", "반품 전용 합성 품목 [봉]", -3, 150, -450, 0, -450],
  ]), "구매현황내역");
  await expect(page.getByRole("button", { name: "① 엑셀 올리기", exact: true })).toBeEnabled();
  await page.locator('input[type="file"]').setInputFiles({
    name: "합성-반품혼합.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }),
  });
  const preview = page.getByRole("region", { name: "업로드 적용일과 단가 확인" });
  await expect(preview.getByRole("status").filter({ hasText: "반품 2행 자동 제외 · 매입 대상 1행" })).toBeVisible();
  await expect(preview.getByText("반품 전용 합성 품목", { exact: false })).toHaveCount(0);
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await page.getByRole("button", { name: "③ 저장 전 확인", exact: true }).click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await expect(review).toContainText("원본 거래 1행");
  await expect(review.getByRole("region", { name: "저장 차단 오류 행" })).toHaveCount(0);
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect.poll(() => dateWrites.length).toBe(1);
  expect(dateWrites[0].rows).toHaveLength(1);
  expect(dateWrites[0].rows[0]).toMatchObject({ selectedSourceRowNumber: 2, quantity: 2, priceSelected: true });
  expect(registration).toEqual({ imports: 0, standards: 0 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("반품만 있는 일반 파일은 다음 단계와 저장을 막는다", async ({ page }) => {
  const { dateWrites, registration } = await purchaseUpload(page, { newProducts: true });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,매입처,구매일,단가,수량,부가세\nRETURN-1,반품 합성 상품,1kg,봉,합성 매입처,2026-11-07,150,-48,0\n");
  await expect(page.getByRole("alert").filter({ hasText: "반품 행만 있어 저장할 정상 매입 행이 없습니다" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: /^③ 저장/ })).toBeDisabled();
  expect(registration).toEqual({ imports: 0, standards: 0 });
  expect(dateWrites).toHaveLength(0);
});

test("과세 구분이 비어 있는 미연결 매입을 보류하고 정상 행을 저장한 뒤 기존 상품에 연결해 한 행만 저장한다", async ({ page }) => {
  const { dateWrites, registration } = await purchaseUpload(page, { newProducts: true });
  await selectPurchaseCsv(page, [
    "ERP 코드,품목,규격,단위,매입처,구매일,단가,수량,부가세",
    "ERP-1,합성 상품,1kg,봉,합성 매입처,2026-11-07,100,2,10",
    "UNKNOWN-1,과세 미확인 합성 품목,1kg,봉,합성 매입처,2026-11-07,120,3,",
  ].join("\n"));
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await page.getByRole("button", { name: /^③ 저장/ }).click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  const blockers = review.locator('section[aria-label="저장 차단 오류 행"]');
  await expect(blockers).toContainText("거래 저장 차단 오류 1행 · 바로 저장 가능 1행 · 보류 0행");
  await expect(blockers).toContainText("원본 3행 · 과세 미확인 합성 품목 · 오류 열 과세 구분 · 과세 구분 입력 필요");
  await expect(review.getByRole("button", { name: "확인한 날짜로 저장", exact: true })).toBeDisabled();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    blockers.getByRole("button", { name: "미저장 행만 내려받기", exact: true }).click()
  ]);
  expect(download.suggestedFilename()).toContain("매입가_미저장행_");
  await blockers.getByRole("button", { name: "오류 1행 보류하고 정상 1행 저장", exact: true }).click();
  await expect(blockers.getByRole("button", { name: "오류 행 보류 취소", exact: true })).toBeVisible();
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();

  await expect.poll(() => dateWrites.length).toBe(1);
  expect(dateWrites[0].rows.map(row => row.selectedSourceRowNumber)).toEqual([2]);
  expect(registration).toEqual({ imports: 1, standards: 1 });
  await expect(page.getByRole("status").filter({ hasText: "오류 1행은 기록·가격에 반영하지 않고" })).toBeVisible();
  const deferredName = page.locator('[data-unmatched-row-id="3"] input[data-unmatched-name]');
  await expect(deferredName).toHaveValue("과세 미확인 합성 품목");

  await page.getByRole("button", { name: /^③ 저장/ }).click();
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "보류한 오류 행만 남았습니다" })).toBeVisible();
  expect(dateWrites).toHaveLength(1);

  await deferredName.fill("합성 상품");
  await page.getByRole("button", { name: "이 상품으로 연결", exact: true }).click();
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();

  await expect.poll(() => dateWrites.length).toBe(2);
  expect(dateWrites[1].rows).toHaveLength(1);
  expect(dateWrites[1].rows[0]).toMatchObject({ selectedSourceRowNumber: 3, quantity: 3, rawValues: expect.arrayContaining(["과세 미확인 합성 품목", "3"]) });
  expect(registration).toEqual({ imports: 1, standards: 1 });
});

test("이미 보류된 반품을 새로고침 뒤 내려받아 수정 행만 저장하고 해결한다", async ({ page }) => {
  const { dateWrites, registration, registeredSuppliers, savedHistory } = await purchaseUpload(page, { recovery: true, pendingReturn: true });

  await page.reload();
  const recovery = page.getByRole("region", { name: "미저장 행 복구", exact: true });
  await expect(recovery).toContainText("원본 2행");
  const [download] = await Promise.all([page.waitForEvent("download"), recovery.getByRole("button", { name: "미저장 행만 내려받기" }).click()]);
  const saved = await readFile(await download.path(), "utf8");
  const corrected = saved.replaceAll("미연결 반품", "합성 상품");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "미저장행-수정.csv", mimeType: "text/csv", buffer: Buffer.from(corrected) });
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await page.getByRole("button", { name: /^③ 저장/ }).click();
  await page.getByRole("region", { name: "저장 전 적용일 확인" }).getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();

  await expect.poll(() => dateWrites.length).toBe(1);
  expect(dateWrites[0].rows).toMatchObject([{ recoveryId: "70000000-0000-4000-8000-000000000001", quantity: -48, priceSelected: false, priceHeld: true }]);
  expect(registration).toEqual({ imports: 0, standards: 0 });
  expect(registeredSuppliers()).toBe(0);
  expect(savedHistory()).toHaveLength(1);
  await page.reload();
  await expect(page.getByRole("region", { name: "미저장 행 복구", exact: true })).toHaveCount(0);

  await expect(page.getByRole("textbox", { name: "합성 상품 품목명", exact: true })).toHaveValue("합성 상품");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "미저장행-수정.csv", mimeType: "text/csv", buffer: Buffer.from(corrected) });
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await page.getByRole("button", { name: /^③ 저장/ }).click();
  await page.getByRole("region", { name: "저장 전 적용일 확인" }).getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect.poll(() => dateWrites.length).toBe(2);
  expect(registration).toEqual({ imports: 0, standards: 0 });
  expect(registeredSuppliers()).toBe(0);
  expect(savedHistory()).toHaveLength(1);
  expect(new Set(savedHistory().map(row => `${row.product_catalog_id}|${row.receipt_date}|${row.line_key}`)).size).toBe(1);
});

async function confirmPurchasePriceJumps(page: Page) {
  const confirmations = page.getByRole("region", { name: "급변 매입가 확인", exact: true }).getByRole("button", { name: "맞음", exact: true });
  while (await confirmations.count()) await confirmations.first().click();
}

async function selectErpPurchaseWorkbook(page: Page) {
  const rows: Array<Array<string | number>> = [
    ["회사명 : 합성회사 / 2026/11/18 ~ 2026/11/20"],
    ["일자-No.", "품목명(규격)", "수량", "단가", "공급가액", "부가세", "합계", "거래처명"]
  ];
  rows.push(["2026/11/20 -4", "합성 상품 [1kg]", 1, 600, 600, "", 600, "합성 매입처"]);
  rows.push(["2026/11/20 -4", "합성 상품 [1kg]", 1, 50000, 50000, "", 50000, "합성 매입처"]);
  for (let index = 2; index < 350; index++) {
    const product = index;
    const day = 18 + (index % 3);
    rows.push([`2026/11/${day} -${index}`, `합성 상품 ${product} [1kg]`, 1, 100 + index, 100 + index, "", 100 + index, "합성 매입처"]);
  }
  rows.push(["2026/11 계", "합계", "", "", "", "", "", ""]);
  rows.push(["2026/11 소계", "합계", "", "", "", "", "", ""]);
  rows.push(["총계", "합계", "", "", "", "", "", ""]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "구매현황내역");
  await page.locator('input[type="file"]').setInputFiles({
    name: "UI0Q1ZMNJ7SUVZJ.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: XLSX.write(workbook, { bookType: "xlsx", type: "buffer" })
  });
}

for (const width of [1440, 390]) test(`supplier links reveal current-price choices without dropping purchase history at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const { writes, receipts, dateWrites } = await purchaseUpload(page, { historyOnlyDefault: true, linkedSupplierConflict: true });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,매입처,구매일,단가\nERP-A,합성 상품,1kg,봉,A매입처,2026-11-19,6000\nERP-B,합성 상품,1kg,봉,B매입처,2026-11-19,5800\n");
  const align = page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ });
  await expect(align).toBeEnabled();
  await align.click();

  const conflicts = page.getByRole("region", { name: "상이 단가 선택", exact: true });
  await expect(conflicts).toBeVisible();
  await expect(conflicts).toContainText("A매입처");
  await expect(conflicts).toContainText("B매입처");
  await expect(conflicts).toContainText("6,000원");
  await expect(conflicts).toContainText("5,800원");
  await expect(page.getByRole("status").filter({ hasText: "가격이 2개인 상품 1개" })).toContainText("정리 필요 1개");
  await expect(page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ })).toBeEnabled();
  await expect(page.getByRole("status").filter({ hasText: "연결 후 같은 상품·적용일" })).toContainText("현재 가격을 바꿀 행을 선택하거나 보류");
  const choice = conflicts.getByRole("button", { name: /원본 3행 · B매입처 수량 - · 5,800원/ });
  expect((await choice.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await choice.click();
  await align.click();

  await (await saveReviewButton(page, 2)).click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await expect(review).toContainText("2026-11-19 · 2행");
  await confirmPurchasePriceJumps(page);
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect.poll(() => dateWrites.length).toBe(1);
  expect(dateWrites[0].rows.map(row => row.unitPrice)).toEqual([6000, 5800]);
  expect(dateWrites[0].rows.filter(row => row.priceSelected)).toMatchObject([{ unitPrice: 5800, supplierName: "B매입처" }]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(writes).toHaveLength(0); expect(receipts).toHaveLength(0);
});

for (const width of [1440, 390]) test(`new-product price choice stays visible through registration and preserves every source row at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const { dateWrites, registration } = await purchaseUpload(page, { historyOnlyDefault: true, newProducts: true, failFirstSave: width === 390 });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,매입처,구매일,단가\nNEW-1,신규 합성 상품,1kg,봉,합성 매입처,2099-11-20,150\nNEW-1,신규 합성 상품,1kg,봉,합성 매입처,2099-11-20,220\n");
  const conflicts = page.getByRole("region", { name: "상이 단가 선택", exact: true });
  await conflicts.getByRole("button", { name: width === 390 ? "이번엔 보류" : /원본 3행/ }).click();
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();

  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  const result = review.getByRole("region", { name: "현재 매입가 선택 결과" });
  await expect(result).toContainText("원본 행은 모두 이력에 저장");
  await expect(result).toContainText(width === 390 ? "이번 현재가 반영 보류" : "현재가로 선택: 원본 3행");
  await expect(result).toContainText("원본 2행 150원 · 원본 3행 220원");
  const futureHold = review.getByRole("status").filter({ hasText: "미래 적용일 현재가 보류" });
  if (width === 1440) await expect(futureHold).toContainText("원본 이력은 저장하지만 적용일이 오기 전에는 현재 매입가를 바꾸지 않습니다");
  else await expect(futureHold).toHaveCount(0);
  if (width === 1440) await page.getByLabel("1행 과세", { exact: true }).selectOption("taxable");
  await page.getByRole("button", { name: /^③ 저장/ }).click();
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();

  if (width === 390) {
    await expect(page.getByRole("alert").filter({ hasText: "입력과 원본 파일은 유지했습니다" })).toBeVisible();
    expect(registration.standards).toBe(1);
    expect(dateWrites).toHaveLength(1);
    await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  }
  await expect.poll(() => dateWrites.length).toBe(width === 390 ? 2 : 1);
  expect(registration.standards).toBe(1);
  const savedRows = dateWrites.at(-1)!.rows;
  expect(savedRows.map(row => [row.selectedSourceRowNumber, row.unitPrice])).toEqual([[2, 150], [3, 220]]);
  expect(savedRows.filter(row => row.priceSelected)).toHaveLength(0);
  expect(savedRows.filter(row => row.priceHeld).map(row => row.selectedSourceRowNumber)).toEqual([width === 390 ? 2 : 3]);
  await page.getByRole("button", { name: "매입 이력", exact: true }).click();
  await expect(page.getByRole("heading", { name: "매입 이력", exact: true }).locator("xpath=ancestor::section[1]")).toContainText("신규 합성 상품");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const width of [1440, 390]) test(`purchase price jumps stay held until confirmed at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const { dateWrites } = await purchaseUpload(page, { historyOnlyDefault: true });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품,1kg,봉,2026-11-20,800\n");
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  const jump = page.getByRole("region", { name: "급변 매입가 확인", exact: true });
  await expect(jump).toContainText("100원 → 800원 (8.0배)");
  await page.getByRole("button", { name: /^③ 저장/ }).click();
  await expect(page.getByRole("region", { name: "저장 요약", exact: true })).toContainText("현재 매입가 바뀜 0품목");
  await jump.getByRole("button", { name: "맞음", exact: true }).click();
  await expect(jump).toHaveCount(0);
  await expect(page.getByRole("region", { name: "저장 요약", exact: true })).toContainText("현재 매입가 바뀜 1품목");
  expect(dateWrites).toHaveLength(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("excluded history row opens the existing file input at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await purchaseUpload(page, { historyOnlyDefault: true });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nUNKNOWN,연결 없는 합성 상품,1kg,봉,2026-11-20,800\n");
  const historyOnly = page.getByLabel("이력만 저장", { exact: true });
  await historyOnly.check();
  await expect(historyOnly).toBeChecked();
  const align = page.getByRole("button", { name: "② 열 확인하고 상품 연결 (이력만 저장)", exact: true });
  await expect(align).toBeVisible();
  await align.click();
  await expect(page.getByRole("status").filter({ hasText: "연결되지 않은 1행 제외" })).toBeVisible();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "원본 수정 후 다시 올리기", exact: true }).click();
  await chooser;
});

for (const width of [1440, 390]) test(`ERP 353-row headers preserve dates and suppliers before current-price choice at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await purchaseUpload(page, { count: 349, historyOnlyDefault: true });
  await selectErpPurchaseWorkbook(page);
  const preview = page.getByRole("region", { name: "업로드 적용일과 단가 확인" });
  await expect(preview).toContainText("행별 적용일");
  await expect(preview.getByRole("cell", { name: "2026-11-18", exact: true }).first()).toBeVisible();
  await expect(preview.getByRole("cell", { name: "2026-11-20", exact: true }).first()).toBeVisible();
  const choice = page.getByRole("region", { name: "상이 단가 선택", exact: true }).getByRole("button", { name: /^원본 3행/ });
  await expect(choice).toBeVisible();
  await choice.click();
  const align = page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ });
  await expect(align).toBeEnabled();
  await align.click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await review.getByLabel("3행 단위", { exact: true }).fill("BOX");
  await expect(review.getByRole("alert")).toHaveCount(0);
  await expect(page.getByText(/서로 다른 원문이 같은 상품·적용일로 연결됩니다/)).toHaveCount(0);
  await expect((await saveReviewButton(page, 350))).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const width of [1280, 390]) {
  test(`row purchase dates choose the latest day despite reversed file order at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const { writes, receipts, dateWrites } = await purchaseUpload(page);
    await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품,1kg,봉,2026-11-07,300\nERP-1,합성 상품,1kg,봉,2026-11-04,200\n");
    const preview = page.getByRole("region", { name: "업로드 적용일과 단가 확인" });
    await expect(preview).toContainText("행별 적용일");
    await expect(preview.getByRole("cell", { name: "2026-11-04", exact: true })).toBeVisible();
    await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
    if (width === 390) await expect(page.getByRole("textbox", { name: "합성 상품 품목명", exact: true }).locator("xpath=ancestor::li[1]")).toContainText(/이번 매입가\s*300원/);
    else await expect(page.getByRole("cell", { name: "300원", exact: true }).first()).toBeVisible();
    await (await saveReviewButton(page, 1)).click();
    const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
    await expect(review).toContainText("2026-11-04 · 1행");
    await expect(review).toContainText("2026-11-07 · 1행");
    const save = review.getByRole("button", { name: "확인한 날짜로 저장", exact: true });
    await expect(review.getByRole("region", { name: "저장 요약", exact: true })).toContainText("새 상품 0개");
    await expect(review.getByRole("region", { name: "저장 요약", exact: true })).toContainText("이력 2행");
    await expect(review.getByRole("region", { name: "저장 요약", exact: true })).toContainText("판매가 바뀜 0품목 · 영향 문서 0개");
    await expect(review.getByRole("checkbox", { name: /확인했습니다/ })).toHaveCount(0);
    await expect(save).toBeEnabled();
    expect(writes).toHaveLength(0); expect(receipts).toHaveLength(0);
    expect((await save.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`purchase-date-review-${width}.png`), fullPage: true });
    await save.click();
    await expect.poll(() => dateWrites.length).toBe(1);
    expect(dateWrites[0].rows.map(row => [row.selectedSourceRowNumber, row.priceDate, row.unitPrice])).toEqual([[3, "2026-11-04", 200], [2, "2026-11-07", 300]]);
    expect(writes).toHaveLength(0); expect(receipts).toHaveLength(0);
  });

  test(`undated conflicting prices require a choice and date confirmation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { writes, receipts, dateWrites } = await purchaseUpload(page);
    await page.getByLabel("매입일", { exact: true }).fill("2026-11-09");
    await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,단가,수량\nERP-1,합성 상품,1kg,봉,150,2\nERP-1,합성 상품,1kg,봉,220,3\n");
    const align = page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ });
    await expect(align).toBeDisabled();
    await expect(page.getByRole("region", { name: "업로드 적용일과 단가 확인" })).toContainText("정리 필요 1개");
    expect(writes).toHaveLength(0);
    await page.getByRole("region", { name: "상이 단가 선택", exact: true }).getByRole("button", { name: /^원본 3행/ }).click();
    await align.click();
    await (await saveReviewButton(page, 1)).click();
    const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
    await confirmPurchasePriceJumps(page);
    await page.getByLabel("매입일", { exact: true }).fill("2026-11-10");
    await expect(review).toContainText("2026-11-10 · 2행");
    await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
    await expect.poll(() => dateWrites.length).toBe(1);
    expect(dateWrites[0].rows.filter(row => row.priceSelected)).toMatchObject([{ cost: 220, priceDate: "2026-11-10" }]);
    expect(dateWrites[0].rows.map(row => row.unitPrice)).toEqual([150, 220]);
    expect(writes).toHaveLength(0); expect(receipts).toHaveLength(0);
  });
}

test("held latest-day conflicts preserve all original rows without promoting an older price", async ({ page }) => {
  const { writes, receipts, dateWrites } = await purchaseUpload(page);
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품,1kg,봉,2026-11-07,300\nERP-1,합성 상품,1kg,봉,2026-11-06,200\nERP-1,합성 상품,1kg,봉,2026-11-07,400\n");
  await page.getByRole("region", { name: "상이 단가 선택", exact: true }).getByRole("button", { name: "이번엔 보류", exact: true }).click();
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await (await saveReviewButton(page, 0)).click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await expect(review).toContainText("가격 반영 보류 1그룹");
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect.poll(() => dateWrites.length).toBe(1);
  expect(dateWrites[0].rows.map(row => row.unitPrice)).toEqual([200, 300, 400]);
  expect(dateWrites[0].rows.filter(row => row.priceHeld)).toMatchObject([{ priceDate: "2026-11-07" }]);
  expect(writes).toHaveLength(0); expect(receipts).toHaveLength(0);
});

test("hold invalid purchase dates and keep unsupported date protection blocked", async ({ page }) => {
  const { writes, receipts } = await purchaseUpload(page, { supported: false });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품,1kg,봉,2026-02-30,300\nERP-1,합성 상품,1kg,봉,2026-11-07,400\n");
  const preview = page.getByRole("region", { name: "업로드 적용일과 단가 확인" });
  const align = page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ });
  await expect(preview.getByText("구매일 오류 1행 · 이력과 현재가에서 제외", { exact: true })).toBeVisible();
  await expect(preview.getByRole("listitem").filter({ hasText: "2행 합성 상품 · 구매일 누락 또는 형식 오류" })).toBeVisible();
  await expect(align).toBeEnabled();
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품,1kg,봉,2026-02-30,300\n");
  await expect(preview.getByRole("alert")).toContainText("저장할 수 있는 구매일이 없습니다");
  await expect(align).toBeDisabled();
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품,1kg,봉,2026-11-07,300\n");
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await (await saveReviewButton(page, 1)).click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await expect(review).toContainText("준비 중");
  await expect(review.getByRole("button", { name: "확인한 날짜로 저장", exact: true })).toBeDisabled();
  expect(writes).toHaveLength(0); expect(receipts).toHaveLength(0);
});

test("more than 100 price changes are blocked before any receipt or product writes", async ({ page }) => {
  const { writes, receipts } = await purchaseUpload(page, { count: 101, supported: false });
  const rows = Array.from({ length: 101 }, (_, index) => `ERP-${index + 1},${index ? `합성 상품 ${index + 1}` : "합성 상품"},1kg,봉,300`);
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,단가\n" + rows.join("\n"));
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await (await saveReviewButton(page, 101)).click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await expect(review.getByRole("alert")).toContainText("최대 100건");
  await expect(review.getByRole("button", { name: "확인한 날짜로 저장", exact: true })).toBeDisabled();
  expect(writes).toHaveLength(0); expect(receipts).toHaveLength(0);
});


test("undated conflict-free uploads for today keep the existing save path without date support", async ({ page }) => {
  const { writes, receipts } = await purchaseUpload(page, { supported: false });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,단가\nERP-1,합성 상품,1kg,봉,300\n");
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await (await saveReviewButton(page, 1)).click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await expect(review).not.toContainText("준비 중");
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0].changes[0]).toMatchObject({ cost: 300 });
  expect(writes[0].changes[0]).not.toHaveProperty("priceDate");
  expect(receipts).toHaveLength(1);
});


test("purchase rows older than the current price remain history-only", async ({ page }) => {
  const { writes, receipts, dateWrites } = await purchaseUpload(page, { currentDate: "2026-11-08" });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품,1kg,봉,2026-11-07,300\nERP-1,합성 상품,1kg,봉,2026-11-04,200\n");
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await (await saveReviewButton(page, 0)).click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await expect(review.getByRole("region", { name: "저장 요약", exact: true })).toContainText("현재 매입가 바뀜 0품목");
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect.poll(() => dateWrites.length).toBe(1);
  expect(dateWrites[0].rows.map(row => row.priceDate)).toEqual(["2026-11-04", "2026-11-07"]);
  expect(writes).toHaveLength(0); expect(receipts).toHaveLength(0);
});


for (const width of [1280, 390]) test(`all 188 conflicting groups can be held together and individually changed at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const { writes, receipts } = await purchaseUpload(page, { count: 188 });
  const rows = Array.from({ length: 188 }, (_, index) => [150, 220].map(cost =>
    `ERP-${index + 1},${index ? `합성 상품 ${index + 1}` : "합성 상품"},1kg,봉,${cost}`)).flat();
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,단가\n" + rows.join("\n"));
  const preview = page.getByRole("region", { name: "업로드 적용일과 단가 확인" });
  await expect(preview.getByRole("status")).toContainText("정리 필요 188개");
  await expect(page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ })).toBeEnabled();
  const conflicts = page.getByRole("region", { name: "상이 단가 선택", exact: true });
  const firstHold = conflicts.getByRole("button", { name: "이번엔 보류", exact: true }).first();
  const firstChoice = conflicts.getByRole("button", { name: /^원본 2행/ }).first();
  await preview.getByRole("button", { name: "미선택 188개 모두 이번 가격 반영 보류", exact: true }).click();
  await expect(preview.getByRole("status")).toContainText("정리 필요 0개");
  await expect(firstHold).toHaveAttribute("aria-pressed", "true");
  await firstChoice.click();
  await expect(firstChoice).toHaveAttribute("aria-pressed", "true");
  await expect(preview.getByRole("status")).toContainText("정리 필요 0개");
  await expect(page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(writes).toHaveLength(0); expect(receipts).toHaveLength(0);
});

for (const width of [1280, 390]) test(`past imports can be saved as history only without choosing 188 conflicts at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const { dateWrites, pricingCommands, writes, receipts } = await purchaseUpload(page, { count: 188, historyOnlyDefault: true });
  await page.getByLabel("매입일", { exact: true }).fill("2026-11-01");
  const rows = Array.from({ length: 188 }, (_, index) => [150, 220].map(cost =>
    `ERP-${index + 1},${index ? `합성 상품 ${index + 1}` : "합성 상품"},1kg,봉,${cost}`)).flat();
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,단가\n" + rows.join("\n"));
  const preview = page.getByRole("region", { name: "업로드 적용일과 단가 확인" });
  await expect(page.getByRole("radio", { name: "현재 매입가 변경", exact: true })).toBeChecked();
  await page.getByRole("radio", { name: "이력만 저장", exact: true }).check();
  await expect(preview).toContainText("상이 단가 188품목의 모든 원문 행을 매입 이력에 보존합니다");
  const align = page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ });
  await expect(align).toBeEnabled(); await align.click();
  await (await saveReviewButton(page, 376)).click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await expect(review).toContainText("매입 이력 376행 · 현재 가격 변경 0품목");
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect.poll(() => dateWrites.length).toBe(1);
  expect(dateWrites[0].rows).toHaveLength(376);
  expect(dateWrites[0].rows.filter(row => row.priceSelected)).toHaveLength(0);
  expect(dateWrites[0].rows.filter(row => row.priceHeld)).toHaveLength(188);
  const result = page.getByRole("region", { name: "매입가 저장 결과" });
  await expect(result).toContainText("현재 매입가 변경 0품목 / 이력만 188품목");
  await expect(result).toHaveClass(/border-amber-300/);
  await expect(result.getByRole("button", { name: "다시 저장", exact: true })).toBeVisible();
  expect(pricingCommands).toHaveLength(0); expect(writes).toHaveLength(0); expect(receipts).toHaveLength(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("Excel date cells display an ISO row date", async ({ page }) => {
  await purchaseUpload(page);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ["ERP 코드", "품목", "규격", "단위", "구매일", "단가"],
    ["ERP-1", "합성 상품", "1kg", "봉", new Date("2026-11-07T00:00:00Z"), 300]
  ]), "합성 구매일");
  await page.locator('input[type="file"]').setInputFiles({ name: "합성-구매일.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) });
  const preview = page.getByRole("region", { name: "업로드 적용일과 단가 확인" });
  await expect(preview.getByRole("cell", { name: "2026-11-07", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ })).toBeEnabled();
});


test("different suppliers on the same product and day require an explicit source choice", async ({ page }) => {
  const { writes, receipts, dateWrites } = await purchaseUpload(page, { multipleSuppliers: true });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,매입처,구매일,단가\nERP-1,합성 상품,1kg,봉,A매입처,2026-11-07,150\nERP-1,합성 상품,1kg,봉,B매입처,2026-11-07,220\n");
  const align = page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ });
  await expect(align).toBeDisabled();
  const conflicts = page.getByRole("region", { name: "상이 단가 선택", exact: true });
  const choice = conflicts.getByRole("button", { name: /원본 2행 · A매입처.*150원/ });
  await expect(choice).toHaveAttribute("aria-pressed", "false");
  await expect(conflicts.getByRole("button", { name: /원본 3행 · B매입처.*220원/ })).toHaveCount(1);
  await choice.click();
  await align.click();
  await expect(page.getByRole("cell", { name: "150원", exact: true }).first()).toBeVisible();
  await (await saveReviewButton(page, 1)).click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await confirmPurchasePriceJumps(page);
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect.poll(() => dateWrites.length).toBe(1);
  expect(dateWrites[0].rows.filter(row => row.priceSelected)).toMatchObject([{ cost: 150, supplierProductId: "40000000-0000-4000-8000-000000000001" }]);
  expect(dateWrites[0].rows.map(row => row.unitPrice)).toEqual([150, 220]);
  expect(writes).toHaveLength(0); expect(receipts).toHaveLength(0);
});


for (const width of [390, 1440]) {
  for (const size of [7600, 7500, 2501]) test(`매입가 날짜 묶음 ${size}행 ${width}px`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width, height: 900 });
    const { dateWrites, writes, receipts } = await purchaseUpload(page, { count: 1, chunkedFile: true, failSecondSave: size === 7600 });
    // 최신 거래를 맨 앞에 넣어 파일 순서와 날짜 순서를 구분한다.
    const days = size === 2501 ? [2501] : size === 7600 ? [2500, 2500, 2500, 100] : [2500, 2500, 2500];
    const rows = days.flatMap((count, day) => Array(count).fill(
      `ERP-1,합성 상품,1kg,봉,2026-11-0${6 + day},${110 + day}`,
    )).reverse();
    await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\n" + rows.join("\n"));
    await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
    await (await saveReviewButton(page, 1)).click();
    const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
    await confirmPurchasePriceJumps(page);
    await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
    if (size === 2501) {
      // AGENTS.md 0-0-6: a 2,501-row day is sent alone instead of rejecting the file.
      await expect.poll(() => dateWrites.length, { timeout: 60_000 }).toBe(1);
      expect(dateWrites[0].rows).toHaveLength(2501);
    } else {
      if (size === 7600) {
        const retry = page.getByRole("button", { name: "2번째 묶음부터 다시 저장", exact: true });
        await expect(retry).toBeVisible({ timeout: 60_000 });
        expect(dateWrites).toHaveLength(2);
        await retry.click();
        await expect.poll(() => dateWrites.length, { timeout: 60_000 }).toBe(5);
        expect(dateWrites[2].rows).toEqual(dateWrites[1].rows);
        expect(dateWrites[2].batchId).toBe(dateWrites[1].batchId);
      } else {
        await expect.poll(() => dateWrites.length, { timeout: 60_000 }).toBe(3);
      }
      // 12/31: 저장 결과는 요약 목록으로 나뉘어 보인다 — 결과 상자 전체에서 확인한다.
      const summary = page.getByRole("status").filter({ hasText: "묶음별 저장:" }).first();
      await expect(summary).toContainText(days.map(n => n + "행").join(" + "), { timeout: 60_000 });
      await expect(summary).toContainText("되돌리기");
      const committed = dateWrites.filter((_, i) => size !== 7600 || i !== 1);
      expect(committed.map(batch => batch.rows.length)).toEqual(days);
      expect(new Set(committed.map(batch => batch.batchId)).size).toBe(days.length);
      committed.forEach((batch, i) => {
        expect(Array.from(new Set(batch.rows.map(row => row.priceDate)))).toEqual([`2026-11-0${6 + i}`]);
      });
      const saved = committed.flatMap(batch => batch.rows);
      expect(new Set(saved.map(row => row.selectedSourceRowNumber)).size).toBe(size);
      // The API picks one price per product and day. The catalog must end on the newest day.
      expect(saved.filter(row => row.priceSelected)).toMatchObject(days.map((_, i) => ({
        priceDate: `2026-11-0${6 + i}`, unitPrice: 110 + i, cost: 110 + i,
      })));
      const refresh = page.waitForResponse(response => new URL(response.url()).pathname === "/api/price-sheets/costs" && response.request().method() === "GET");
      await page.reload();
      const catalog = await (await refresh).json();
      expect(catalog.products).toMatchObject([{ cost: 109 + days.length, priceDate: `2026-11-0${5 + days.length}` }]);
    }
    expect(writes).toHaveLength(0);
    expect(receipts).toHaveLength(0);
  });
}

test("390px saves all 2500 synthetic rows and 745 selections through v2 only", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const { writes, receipts, dateWrites } = await purchaseUpload(page, { count: 745 });
  const rows = Array.from({ length: 2500 }, (_, index) => {
    const item = index % 745;
    return `ERP-${item + 1},${item ? `합성 상품 ${item + 1}` : "합성 상품"},1kg,봉,125`;
  });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,단가\n" + rows.join("\n"));
  const align = page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ });
  await expect(align).toBeEnabled();
  const started = Date.now();
  await align.click();
  const save = (await saveReviewButton(page, 745));
  await expect(save).toBeEnabled();
  console.info(`purchase-date-ui synthetic rows=2500 products=745 width=390 alignMs=${Date.now() - started}`);
  await save.click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await expect(review).toContainText("원본 거래 2500행");
  await confirmPurchasePriceJumps(page);
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect.poll(() => dateWrites.length).toBe(1);
  expect(dateWrites[0].rows).toHaveLength(2500);
  expect(dateWrites[0].rows.filter(row => row.priceSelected)).toHaveLength(745);
  expect(new Set(dateWrites[0].rows.map(row => row.selectedSourceRowNumber)).size).toBe(2500);
  await page.reload();
  await page.getByRole("button", { name: "직전 날짜별 매입가·판매가 함께 되돌리기", exact: true }).click();
  await page.getByRole("dialog", { name: "직전 변경 되돌리기", exact: true }).getByRole("button", { name: "되돌리기", exact: true }).click();
  await expect.poll(() => dateWrites.length).toBe(2);
  expect(dateWrites[1]).toMatchObject({ action: "restore", batchId: dateWrites[0].batchId });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(writes).toHaveLength(0); expect(receipts).toHaveLength(0);
});

for (const width of [1280, 390]) test(`new-product mapping survives failed v2 save and retries the same batch at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const { writes, receipts, dateWrites, registration, catalogImports } = await purchaseUpload(page, { newProducts: true, failFirstSave: true });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,매입처,구매일,단가,수량\nERP-1,합성 상품 원본,1kg,봉,신규 합성 매입처,2026-11-07,300,2\nERP-1,합성 상품 원본,1kg,봉,신규 합성 매입처,2026-11-04,200,1\nERP-1,합성 상품 원본,1kg,봉,신규 합성 매입처,2026-11-03,200,-48\n");
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await page.getByLabel("1행 품목", { exact: true }).fill("검토한 합성 상품");
  await page.getByLabel("1행 규격", { exact: true }).fill("2kg");
  await page.getByLabel("1행 단위", { exact: true }).fill("BOX");
  await page.getByRole("combobox", { name: "1행 과세" }).selectOption("taxable");
  await page.getByRole("button", { name: /③ 저장/ }).click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "합성 원자 저장 실패" })).toBeVisible();
  await expect(review).toContainText("날짜별 가격 적용 미완료: 2행");
  await expect(review).toContainText("새로 등록한 미가격 상품 1개");
  expect(registration).toEqual({ imports: 1, standards: 1 });
  expect(catalogImports).toEqual([{ supplierName: "신규 합성 매입처", products: [expect.objectContaining({ name: "검토한 합성 상품", rawSpec: "2kg", rawUnit: "BOX" })] }]);
  expect(dateWrites[0].rows.every(row => row.productId === "20000000-0000-4000-8000-000000000001")).toBe(true);
  expect(dateWrites[0].rows.every(row => row.supplierProductId === "40000000-0000-4000-8000-000000000001")).toBe(true);
  expect(dateWrites[0].rows).toHaveLength(2);
  expect(new Set(dateWrites[0].rows.map(row => row.selectedSourceRowNumber)).size).toBe(2);
  expect(dateWrites[0].rows.map(row => [row.unit, row.rawValues[3]])).toEqual([["봉", "봉"], ["봉", "봉"]]);
  expect(dateWrites[0].rows.map(row => row.quantity)).toEqual([1, 2]);
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect.poll(() => dateWrites.length).toBe(2);
  expect(dateWrites[1]).toEqual(dateWrites[0]);
  expect(registration).toEqual({ imports: 1, standards: 1 });
  expect(writes).toHaveLength(0); expect(receipts).toHaveLength(0);
  await expect(page.getByRole("status").filter({ hasText: "원본 거래 2행 저장과" })).toBeVisible();
});

test("390px maps a registered BOX product back to its corrected EA receipt and keeps existing products", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const { dateWrites, registration, catalogImports } = await purchaseUpload(page, { mixed: true, failFirstSave: true });
  await selectPurchaseCsv(page, [
    "ERP 코드,품목,규격,단위,매입처,구매일,단가,수량,부가세",
    "ERP-5,합성 상품 5,750ml,,합성 매입처,2026-11-06,120,1,12",
    "ERP-5,합성 상품 5,750ml,BOX,합성 매입처,2026-11-07,120,1,12",
    "ERP-1,합성 상품,1kg,봉,합성 매입처,2026-11-07,110,1,11",
  ].join("\n"));
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await page.getByRole("button", { name: /^새 상품\/확인 필요 \d+개 검토$/ }).click();
  await page.getByRole("button", { name: "새 상품 맞음", exact: true }).click();
  const openReview = page.getByRole("button", { name: "③ 저장 전 확인", exact: true });
  await expect(openReview).toBeEnabled();
  await openReview.click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await review.getByRole("combobox", { name: "저장 전 일괄 입력할 단위" }).fill("EA");
  await review.getByRole("button", { name: "빈 단위 모두 넣기", exact: true }).click();
  await confirmPurchasePriceJumps(page);
  const save = review.getByRole("button", { name: "확인한 날짜로 저장", exact: true });
  await save.click();
  await expect(page.getByRole("alert").filter({ hasText: "합성 원자 저장 실패" })).toBeVisible();
  expect(registration).toEqual({ imports: 1, standards: 1 });
  expect(catalogImports).toEqual([{ supplierName: "합성 매입처", products: [expect.objectContaining({ productCode: "ERP-5", rawUnit: "BOX" })] }]);
  expect(dateWrites).toHaveLength(1);
  const rows = [...dateWrites[0].rows].sort((a, b) => a.selectedSourceRowNumber - b.selectedSourceRowNumber);
  expect(rows.map(row => [row.selectedSourceRowNumber, row.erpCode, row.productId, row.unit, row.rawValues[3]])).toEqual([
    [2, "ERP-5", "20000000-0000-4000-8000-000000000005", "EA", ""],
    [3, "ERP-5", "20000000-0000-4000-8000-000000000005", "BOX", "BOX"],
    [4, "ERP-1", "20000000-0000-4000-8000-000000000001", "봉", "봉"],
  ]);
  await save.click();
  await expect(page.getByRole("status").filter({ hasText: "원본 거래 3행 저장과" })).toBeVisible();
  expect(dateWrites).toEqual([dateWrites[0], dateWrites[0]]);
  expect(registration).toEqual({ imports: 1, standards: 1 });
});

test("already linked supplier product saves without creating another catalog product", async ({ page }) => {
  const { dateWrites, registration } = await purchaseUpload(page, { newProducts: true, alreadyLinked: true });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품,1kg,봉,2026-11-07,300\n");
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await page.getByRole("combobox", { name: "1행 과세" }).selectOption("taxable");
  await page.getByRole("button", { name: /③ 저장/ }).click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect.poll(() => dateWrites.length).toBe(1);
  expect(dateWrites[0].rows[0]).toMatchObject({ productId: "20000000-0000-4000-8000-000000000001", supplierProductId: "40000000-0000-4000-8000-000000000001" });
  expect(registration).toEqual({ imports: 1, standards: 0 });
});

for (const width of [1440, 390]) test(`매입가 화면에서 상품을 골라 확인 뒤 삭제한다 at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await purchaseUpload(page);
  const requests: Array<{ action: string; ids: string[]; apply: boolean }> = [];
  await page.route("**/api/product-catalog", route => {
    const body = route.request().postDataJSON();
    requests.push(body);
    return route.fulfill({ json: { requested: 1, found: 1, deletable: 0, hideOnly: 1, applied: body.apply } });
  });
  await page.getByRole("navigation", { name: "매입가 보기", exact: true }).getByRole("button", { name: "전체", exact: true }).click();
  await expect(page.getByRole("button", { name: "상품 선택 후 삭제", exact: true })).toBeDisabled();
  await page.getByRole("checkbox", { name: "줄 선택", exact: true }).locator("visible=true").first().check();
  const remove = page.getByRole("button", { name: "선택 1개 삭제", exact: true });
  await remove.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("0개 완전 삭제 · 1개 숨김");
  await dialog.getByRole("button", { name: "취소", exact: true }).click();
  expect(requests.map(item => item.apply)).toEqual([false]);
  await remove.click();
  await dialog.getByRole("button", { name: "삭제", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "0개 완전 삭제 · 1개 숨김" })).toBeVisible();
  expect(requests.map(item => item.apply)).toEqual([false, false, true]);
  expect(requests[2]).toMatchObject({ action: "delete-products", ids: ["20000000-0000-4000-8000-000000000001"] });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("새 상품 줄을 이번 업로드에서 삭제하면 저장·등록하지 않는다", async ({ page }) => {
  const { dateWrites, registration } = await purchaseUpload(page, { mixed: true });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품,1kg,봉,2026-11-07,110\nNEW-9,지울 신규 품목,3kg,봉,2026-11-06,300\nNEW-9,지울 신규 품목,3kg,봉,2026-11-07,310\n");
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await page.getByRole("navigation", { name: "매입가 보기", exact: true }).getByRole("button", { name: /^신규/ }).click();
  await page.getByRole("button", { name: "지울 신규 품목 이번 업로드에서 삭제", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("새 상품 1개 · 원본 2행");
  await dialog.getByRole("button", { name: "삭제", exact: true }).click();
  await expect(page.getByText("새 상품 1개(원본 2행)를 이번 업로드에서 지웠습니다.")).toBeVisible();
  await page.getByRole("button", { name: "③ 저장 전 확인", exact: true }).click();
  await page.getByRole("region", { name: "저장 전 적용일 확인" }).getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect.poll(() => dateWrites.length).toBe(1);
  expect(dateWrites[0].rows.map(row => row.erpCode)).toEqual(["ERP-1"]);
  expect(registration).toEqual({ imports: 0, standards: 0 });
});

test("unresolved catalog mapping reports source rows and never guesses an ID", async ({ page }) => {
  const { dateWrites } = await purchaseUpload(page, { newProducts: true, unresolvedMapping: true });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품,1kg,봉,2026-11-07,300\n");
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await page.getByRole("combobox", { name: "1행 과세" }).selectOption("taxable");
  await page.getByRole("button", { name: /③ 저장/ }).click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "연결 미완료 원본 행: 2" })).toBeVisible();
  expect(dateWrites).toHaveLength(0);
});

test("blank product mapping points to the source row and retries after editing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const { dateWrites } = await purchaseUpload(page, { newProducts: true });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품,1kg,봉,2026-11-07,300\n");
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await page.getByRole("combobox", { name: "1행 과세" }).selectOption("taxable");
  await page.getByRole("button", { name: /③ 저장/ }).click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await review.getByRole("button", { name: "원본 2행 연결 입력", exact: true }).click();
  const input = page.locator('[data-unmatched-row-id="2"] input[data-unmatched-name]');
  await input.fill("");
  await expect(review.getByRole("status", { name: "저장 차단 오류 행", exact: true })).toContainText("원본 2행 · 합성 상품 · 오류 열 품목 · 품목 입력 필요");
  await expect(review.getByRole("button", { name: "확인한 날짜로 저장", exact: true })).toBeDisabled();
  expect(dateWrites).toHaveLength(0);
  await input.fill("합성 상품 수정");
  await expect(review.getByRole("status", { name: "저장 차단 오류 행", exact: true })).toHaveCount(0);
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect.poll(() => dateWrites.length).toBe(1);
});


for (const width of [1440, 390]) {
  test(`미연결 원본 행 바로가기에서 같은 품목에 초점을 둔다 (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { dateWrites, receipts, registration } = await purchaseUpload(page, { newProducts: true });
    await selectPurchaseCsv(page, [
      "ERP 코드,품목,규격,단위,구매일,단가",
      "FIXTURE-1,합성 원본 첫째,1kg,봉,2026-11-07,300",
      "FIXTURE-2,합성 원본 둘째,1kg,봉,2026-11-07,400",
    ].join("\n"));
    await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
    await page.getByRole("combobox", { name: "1행 과세" }).selectOption("taxable");
    await page.getByRole("combobox", { name: "2행 과세" }).selectOption("taxable");
    await page.getByRole("button", { name: /③ 저장/ }).click();

    const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
    const shortcut = review.getByRole("button", { name: "원본 3행 연결 입력", exact: true });
    await expect(shortcut).toBeVisible();
    await shortcut.click();
    const input = page.locator('[data-unmatched-row-id="3"] input[data-unmatched-name]');
    await expect(input).toBeFocused();
    await expect(input).toHaveValue("합성 원본 둘째");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(dateWrites).toHaveLength(0);
    expect(receipts).toHaveLength(0);
    expect(registration).toEqual({ imports: 0, standards: 0 });
  });
}

test("date rollout blocks direct v1 cost changes without leaving a stale price date", async ({ page }) => {
  const { writes, receipts, dateWrites } = await purchaseUpload(page);
  await expect(page.getByText("날짜별 저장을 사용 중입니다.", { exact: false })).toBeVisible();
  await expect(page.getByRole("spinbutton", { name: "합성 상품 변경 후 매입가 수정" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^③ 저장/ })).toBeDisabled();
  expect(writes).toHaveLength(0); expect(receipts).toHaveLength(0); expect(dateWrites).toHaveLength(0);
});

test("현재 매입가 변경은 기준일 없는 기존가를 자동 교체한다", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const { dateWrites } = await purchaseUpload(page, { historyOnlyDefault: true, undatedCurrent: true });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품,1kg,봉,2026-11-07,300\nERP-1,합성 상품,1kg,봉,2026-11-04,200\n");
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await page.getByRole("button", { name: /^③ 저장/ }).click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await expect(review).toContainText("기준일 미확정 기존가 1품목");
  await expect(review.getByRole("cell", { name: "100원", exact: true })).toBeVisible();
  await expect(review.getByRole("cell", { name: "2026-11-07", exact: true }).first()).toBeVisible();
  await expect(review).toContainText("기준일 없는 상품은 이번 적용일의 현재 매입가로 자동 교체합니다");
  await expect(review.getByRole("checkbox", { name: "기준일 없는 기존가 교체", exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("purchase-date-undated-current-390.png"), fullPage: true });
  await confirmPurchasePriceJumps(page);
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect.poll(() => dateWrites.length).toBe(1);
  expect(dateWrites[0].rows[1]).toMatchObject({ priceDate: "2026-11-07", replaceUndatedCurrent: true, expectedPurchasePrice: 100 });
  expect(dateWrites[0].rows[0]).not.toHaveProperty("replaceUndatedCurrent");
  await expect(page.getByRole("region", { name: "매입가 저장 결과" })).toContainText("현재 매입가 변경 1품목 / 이력만 0품목");
  await expect(page.getByRole("status").filter({ hasText: "기준일 없는 상품 1품목은 이번 적용일의 현재 매입가로 자동 교체했습니다" })).toBeVisible();
});

for (const committed of [false, true]) test(`refresh recovers the exact persisted batch after response failure: committed=${committed}`, async ({ page }) => {
  const { dateWrites } = await purchaseUpload(page, { loseFirstResponse: committed, failFirstSaveThenReload: !committed, newerLatestBatch: committed });
  const csv = "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품,1kg,봉,2026-11-07,300\n";
  const saveFile = async () => {
    await selectPurchaseCsv(page, csv);
    await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
    await (await saveReviewButton(page, 1)).click();
    const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
    await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  };
  await saveFile();
  await expect.poll(() => dateWrites.length).toBe(1);
  await expect(page.getByRole("alert").filter({ hasText: "입력과 원본 파일은 유지했습니다" })).toBeVisible();
  const pending = await page.evaluate(() => JSON.parse(localStorage.getItem("maju:purchase-date-pending:00000000-0000-4000-8000-000000000001")!));
  expect(Object.keys(pending).sort()).toEqual(["digest", "id"]);
  expect(pending.id).toBe(dateWrites[0].batchId); expect(pending.digest).toMatch(/^[0-9a-f]{64}$/);
  await page.reload();
  if (committed) {
    await expect(page.getByRole("status").filter({ hasText: "이전 요청의 원본 거래 1행 저장이 이미 완료" })).toBeVisible();
    expect(dateWrites).toHaveLength(1);
  } else {
    await saveFile();
    await expect.poll(() => dateWrites.length).toBe(2);
    expect(dateWrites[1]).toEqual(dateWrites[0]);
  }
  await expect.poll(() => page.evaluate(() => localStorage.getItem("maju:purchase-date-pending:00000000-0000-4000-8000-000000000001"))).toBeNull();
});

for (const width of [1440, 390]) test(`Stage A mixed file preserves all transactions through retry, history and reload restore at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const { dateWrites, writes, receipts, registration, pricingCommands } = await purchaseUpload(page, { mixed: true, failFirstSave: true });
  const csv = ["ERP 코드,품목,규격,단위,구매일,단가,수량,공급가액,부가세,합계",
    "ERP-1,합성 상품,1kg,봉,2026-11-07,150,1,150,15,165",
    "ERP-2,합성 상품 2,500g,EA,2026-11-07,80,2,160,16,176",
    "ERP-3,합성 상품 3,2kg,BOX,2026-11-07,100,3,300,30,330",
    "ERP-4,합성 상품 4,1kg,봉,2026-11-07,120,4,480,48,528",
    "ERP-4,합성 상품 4,1kg,봉,2026-11-07,130,5,650,65,715",
    "ERP-5,합성 상품 5,750ml,병,2026-11-07,90,6,540,54,594"].join("\n");
  await selectPurchaseCsv(page, csv);
  const stageBar = page.getByRole("button", { name: "① 엑셀 올리기", exact: true }).locator("xpath=ancestor::header[1]");
  await expect(stageBar).toHaveCSS("position", "sticky");
  await expect(stageBar.getByRole("button", { name: "① 엑셀 올리기", exact: true })).toBeVisible();
  await expect(stageBar.getByRole("button", { name: /^② 열 확인하고 상품 연결/ })).toBeVisible();
  await expect(stageBar.getByRole("button", { name: /^② 열 확인하고 상품 연결/ })).toBeEnabled();
  await expect(page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ })).toBeEnabled();
  await page.getByRole("region", { name: "상이 단가 선택", exact: true }).getByRole("button", { name: "이번엔 보류", exact: true }).click();
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  const nav = page.getByRole("navigation", { name: "매입가 보기", exact: true });
  await expect(nav.getByRole("button", { name: "인상 1", exact: true })).toBeVisible();
  await expect(nav.getByRole("button", { name: "인하 1", exact: true })).toBeVisible();
  // CC-72: 기존 상품과 이름이 비슷한 새 상품(합성 상품 5)은 줄마다 "새 상품 맞음"을 골라야 저장된다.
  await expect(page.getByRole("button", { name: /^③ 저장/ })).toBeDisabled();
  await page.getByRole("button", { name: "새 상품/확인 필요 1개 검토", exact: true }).click();
  await expect(nav.getByRole("button", { name: /^신규/ })).toHaveAttribute("aria-pressed", "true");
  const notDuplicate = page.getByRole("button", { name: "새 상품 맞음" });
  while (await notDuplicate.count()) await notDuplicate.first().click();
  await page.getByRole("button", { name: /^③ 저장/ }).click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await expect(review).toContainText("원본 거래 6행"); await expect(review).toContainText("가격 반영 보류 1그룹");
  await confirmPurchasePriceJumps(page);
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "합성 원자 저장 실패" })).toBeVisible();
  expect(registration).toEqual({ imports: 1, standards: 1 });
  const deniedRoute = "**/api/price-sheets/costs?*";
  await page.route(deniedRoute, route => route.fulfill({ status: 403, json: { message: "Forbidden" } }));
  await page.getByRole("button", { name: "목록 새로고침", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "관리자에게 권한을 확인한 뒤 다시 시도" })).toBeVisible();
  await expect(review.getByRole("button", { name: "확인한 날짜로 저장", exact: true })).toBeDisabled();
  expect(dateWrites).toHaveLength(1);
  await page.unroute(deniedRoute);
  await page.getByRole("button", { name: "목록 새로고침", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "관리자에게 권한" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^③ 저장/ })).toBeEnabled();
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect(page.getByRole("region", { name: "매입가 저장 결과" })).toContainText("현재 매입가 변경 3품목 / 이력만 2품목");
  await expect(nav.getByRole("button", { name: "매입 이력", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(dateWrites).toHaveLength(2); expect(dateWrites[1]).toEqual(dateWrites[0]);
  const rows = dateWrites[1].rows;
  expect(rows.map(row => [row.selectedSourceRowNumber, row.cost, row.quantity, row.supplyAmount, row.vatAmount, row.totalAmount])).toEqual([
    [2, 150, 1, 150, 15, 165], [3, 80, 2, 160, 16, 176], [4, 100, 3, 300, 30, 330],
    [5, 120, 4, 480, 48, 528], [6, 130, 5, 650, 65, 715], [7, 90, 6, 540, 54, 594]
  ]);
  expect(rows.filter(row => row.priceSelected)).toHaveLength(3); expect(rows.filter(row => row.priceHeld)).toHaveLength(2);
  expect(rows[2]).toMatchObject({ cost: 100, priceSelected: false, priceHeld: true });
  expect(rows[4].priceSelected).toBe(false);
  expect(rows[4].rawValues[5]).toBe("130");
  expect(rows[5]).toMatchObject({ productId: "20000000-0000-4000-8000-000000000005", unit: "병", spec: "750ml" });
  await nav.getByRole("button", { name: "전체", exact: true }).click();
  const productRow = (name: string) => page.getByRole("textbox", { name: `${name} 품목명`, exact: true }).locator(width === 390 ? "xpath=ancestor::li[1]" : "xpath=ancestor::tr[1]");
  const expectCurrentCost = async (name: string, cost: number) => {
    const row = productRow(name);
    if (width === 390) await expect(row).toContainText(new RegExp(`현재 매입가\\s*${cost}원`));
    else await expect(row.locator('[data-col="current"]')).toContainText(`${cost}원`);
  };
  await expectCurrentCost("합성 상품", 150);
  await expectCurrentCost("합성 상품 2", 80);
  await expectCurrentCost("합성 상품 5", 90);
  await nav.getByRole("button", { name: "매입 이력", exact: true }).click();
  const history = page.getByRole("heading", { name: "매입 이력", exact: true }).locator("xpath=ancestor::section[1]");
  await expect(history).toContainText(`직전 업로드 묶음 · ${dateWrites[1].receiptDate} · 합성-구매일.csv · 원본 6행 · 저장 완료`);
  await expect(history.getByRole("button", { name: "합성 상품 2", exact: true })).toBeVisible();
  await expect(history).toContainText("500g · EA"); await expect(history).toContainText("2kg · BOX");
  await page.reload();
  await page.getByRole("button", { name: "매입 이력", exact: true }).click();
  await page.getByRole("heading", { name: "매입 이력", exact: true }).locator("xpath=ancestor::section[1]").getByRole("button", { name: "직전 날짜별 매입가·판매가 함께 되돌리기", exact: true }).click();
  await page.getByRole("dialog", { name: "직전 변경 되돌리기", exact: true }).getByRole("button", { name: "되돌리기", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "원본 거래를 함께 복구했습니다" })).toBeVisible();
  expect(dateWrites[2]).toMatchObject({ action: "restore", batchId: dateWrites[0].batchId });
  await page.getByRole("button", { name: "전체", exact: true }).click();
  await expectCurrentCost("합성 상품", 100);
  await expectCurrentCost("합성 상품 2", 100);
  await expectCurrentCost("합성 상품 5", 0);
  await page.getByRole("button", { name: "매입 이력", exact: true }).click();
  await expect(page.getByRole("heading", { name: "매입 이력", exact: true }).locator("xpath=ancestor::section[1]")).toContainText("조회 조건에 맞는 매입 기록이 없습니다");
  expect(registration).toEqual({ imports: 1, standards: 1 });
  expect(pricingCommands).toEqual([]); expect(writes).toEqual([]); expect(receipts).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const width of [1280, 390]) test(`empty catalog, failed retry and forbidden guidance recover without writes at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const { dateWrites, writes, receipts } = await purchaseUpload(page, { supported: false });
  let status = 200;
  const pageErrors: string[] = []; page.on("pageerror", error => pageErrors.push(error.message));
  await page.route("**/api/price-sheets/costs?*", route => route.fulfill({ status, json: status === 200 ? { products: [], changes: [], suppliers: [], batchEnabled: true, latestBatch: null } : { message: status === 403 ? "Forbidden" : "합성 목록 조회 실패" } }));
  await page.reload();
  await expect(page.getByText("상품이 없습니다. 엑셀을 올리거나 상품관리에서 상품을 등록해 주세요.", { exact: true })).toBeVisible();
  status = 503; await page.reload();
  const alert = page.getByRole("alert").filter({ hasText: "합성 목록 조회 실패" });
  await expect(alert).toBeVisible();
  const retry = alert.getByRole("button", { name: "목록 새로고침", exact: true });
  expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await retry.click(); await expect(alert).toBeVisible();
  const blocked = page.getByRole("button", { name: "상품 목록 다시 불러오기", exact: true });
  await expect(blocked).toBeVisible();
  status = 403; await retry.click();
  await expect(page.getByRole("alert").filter({ hasText: "관리자에게 권한을 확인한 뒤 다시 시도" })).toBeVisible();
  await expect(page.getByRole("button", { name: "③ 저장 (0건)", exact: true })).toBeDisabled();
  status = 200; await page.getByRole("button", { name: "목록 새로고침", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: /조회 실패|관리자에게 권한/ })).toHaveCount(0);
  await expect(blocked).toHaveCount(0);
  await expect(page.getByText("상품이 없습니다. 엑셀을 올리거나 상품관리에서 상품을 등록해 주세요.", { exact: true })).toBeVisible();
  expect(pageErrors).toEqual([]); expect(dateWrites).toEqual([]); expect(writes).toEqual([]); expect(receipts).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const width of [1440, 390]) test(`receipt correction keeps its audit revision separate from current costs at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const { dateWrites, writes, receipts, pricingCommands } = await purchaseUpload(page, { supported: false });
  const rows: PurchaseHistoryRow[] = [{ id: "60000000-0000-4000-8000-000000000001", product_catalog_id: "20000000-0000-4000-8000-000000000001",
    receipt_date: "2026-11-07", line_key: "synthetic", product_name: "합성 상품", spec: "1kg", unit: "봉", supplier_name: "합성 매입처",
    quantity: 2, unit_cost_ex_vat: 100, total_amount: 220, correctionRevision: 0, correctable: true }];
  const corrections: Array<{ action: "correct" | "delete" | "add"; id?: string; receiptDate?: string; productName?: string; cost?: number; reason: string; expectedRevision: number }> = [];
  await page.route("**/api/price-sheets/receipts*", route => {
    if (route.request().method() === "PATCH") {
      const body = route.request().postDataJSON(); corrections.push(body);
      if (body.action === "delete") rows.splice(rows.findIndex((row) => row.id === body.id), 1);
      else if (body.action === "add") rows.push({ id: "60000000-0000-4000-8000-000000000002", receipt_date: body.receiptDate, line_key: "manual", product_name: body.productName,
        spec: body.spec, unit: body.unit, supplier_name: body.supplier, quantity: body.quantity, unit_cost_ex_vat: body.cost, correctionRevision: 0, correctable: true });
      else rows[0] = { ...rows[0], unit_cost_ex_vat: body.cost, corrected: true, correctionRevision: 1 };
      return route.fulfill({ json: { ok: true } });
    }
    const params = new URL(route.request().url()).searchParams;
    return route.fulfill({ json: params.has("summary") ? { summary: summarizePurchaseHistory(rows), canCorrect: true } : { rows, hasMore: false, canCorrect: true } });
  });
  await page.getByRole("button", { name: "매입 이력", exact: true }).click();
  const history = page.getByRole("heading", { name: "매입 이력", exact: true }).locator("xpath=ancestor::section[1]");
  await history.getByRole("button", { name: "합성 상품", exact: true }).click();
  await history.getByRole("button", { name: "2026-11-07 합성 상품 매입 기록 정정", exact: true }).click();
  await expect(page.getByText("원본과 감사 기록은 보존합니다.", { exact: false })).toBeVisible();
  await page.getByLabel("정정 단가", { exact: true }).fill("110");
  await page.getByLabel("정정 사유", { exact: true }).fill("합성 오입력 정정");
  await page.getByRole("button", { name: "정정 저장", exact: true }).click();
  await expect.poll(() => corrections.length).toBe(1);
  expect(corrections[0]).toMatchObject({ action: "correct", id: rows[0].id, cost: 110, expectedRevision: 0, reason: "합성 오입력 정정" });
  expect(rows[0]).toMatchObject({ quantity: 2, total_amount: 220, correctionRevision: 1, corrected: true });
  await expect(history.getByText("110원", { exact: true }).first()).toBeVisible();
  await history.getByRole("button", { name: "매입 줄 직접 추가", exact: true }).click();
  await page.getByLabel("직접 추가 매입일", { exact: true }).fill("2026-11-08");
  await page.getByLabel("직접 추가 품목명", { exact: true }).fill("수동 상품");
  await page.getByLabel("정정 수량", { exact: true }).fill("0.3");
  await page.getByLabel("정정 단가", { exact: true }).fill("120");
  await page.getByLabel("정정 사유", { exact: true }).fill("누락 매입 직접 추가");
  await page.getByRole("button", { name: "직접 추가", exact: true }).click();
  await expect.poll(() => corrections.length).toBe(2);
  expect(corrections[1]).toMatchObject({ action: "add", productName: "수동 상품", receiptDate: "2026-11-08", cost: 120 });
  await history.getByRole("button", { name: "수동 상품", exact: true }).click();
  await history.getByRole("button", { name: "2026-11-08 수동 상품 매입 기록 삭제", exact: true }).click();
  await page.getByLabel("정정 사유", { exact: true }).fill("잘못 추가한 줄 삭제");
  await page.getByRole("button", { name: "삭제 기록 저장", exact: true }).click();
  await expect.poll(() => corrections.length).toBe(3);
  expect(corrections[2]).toMatchObject({ action: "delete", reason: "잘못 추가한 줄 삭제" });
  await page.getByRole("button", { name: "전체", exact: true }).click();
  if (width === 390) await expect(page.getByRole("textbox", { name: "합성 상품 품목명", exact: true }).locator("xpath=ancestor::li[1]")).toContainText(/현재 매입가\s*100원/);
  else await expect(page.getByRole("cell", { name: "100원", exact: true }).first()).toBeVisible();
  expect(dateWrites).toEqual([]); expect(writes).toEqual([]); expect(receipts).toEqual([]); expect(pricingCommands).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const width of [1440, 390]) test(`purchase history shows upload and two prior dates for a large batch at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const { dateWrites, writes, receipts, pricingCommands } = await purchaseUpload(page);
  const productCount = 456;
  const rows: PurchaseHistoryRow[] = Array.from({ length: productCount }, (_, index) => [
    { receipt_date: "2026-11-20", unit_cost_ex_vat: 120 + index },
    { receipt_date: "2026-11-19", unit_cost_ex_vat: 110 + index },
    { receipt_date: "2026-11-18", unit_cost_ex_vat: 100 + index }
  ]).flat().map((row, index) => ({ ...row, id: `history-${index}`, product_catalog_id: `product-${Math.floor(index / 3)}`,
    line_key: `line-${Math.floor(index / 3)}`, product_name: `대용량 품목 ${Math.floor(index / 3) + 1}`, spec: "1kg", unit: "봉", supplier_name: index < 3 ? "=합성 매입처" : "합성 매입처", quantity: 1 }));
  rows.push({ ...rows[0], id: "history-extra", unit_cost_ex_vat: 121 });
  await page.route("**/api/price-sheets/receipts*", route => {
    const params = new URL(route.request().url()).searchParams;
    const selected = params.has("productId") ? rows.filter((row) => row.product_catalog_id === params.get("productId")) : rows;
    return route.fulfill({ json: params.has("summary") ? { summary: summarizePurchaseHistory(selected), canCorrect: false } : { rows: selected, hasMore: false, canCorrect: false } });
  });
  await page.route("**/api/price-sheets/costs/date-batches*", async route => route.fulfill({ json: { enabled: true, historyOnlyDefaultEnabled: true, maxRows: 5000,
    latestBatch: { id: "batch-large", status: "completed", recalcRunId: null, rowCount: 1369, historyOnlyProductCount: 456,
      sourceFileName: "합성-1369행.xlsx", receiptDate: "2026-11-20" }, undatedPrices: [] } }));
  await page.reload();
  await page.getByRole("button", { name: "매입 이력", exact: true }).click();
  const history = page.getByRole("heading", { name: "매입 이력", exact: true }).locator("xpath=ancestor::section[1]");
  const first = history.getByRole("button", { name: "대용량 품목 1", exact: true }).locator(width === 390 ? "xpath=ancestor::li[1]" : "xpath=ancestor::tr[1]");
  await expect(history).toContainText("원본 1,369행");
  await expect(first).toContainText("2026-11-20"); await expect(first).toContainText("120원 · 121원");
  await expect(first).toContainText("2026-11-19"); await expect(first).toContainText("110원");
  await expect(first).toContainText("2026-11-18"); await expect(first).toContainText("100원");
  if (width === 1440) {
    const nameSort = history.getByRole("button", { name: /^품목 [↕↑↓]$/ });
    await nameSort.click();
    await nameSort.click();
    const firstTableRow = history.getByRole("row").nth(1);
    await expect(firstTableRow.getByRole("button", { name: "대용량 품목 " + productCount, exact: true })).toBeVisible();
    const pageSize = history.getByRole("combobox", { name: "보기", exact: true });
    await expect(pageSize.getByRole("option", { name: "500개", exact: true })).toHaveCount(1);
    await pageSize.selectOption({ label: "500개" }, { timeout: 10000 });
    await expect.poll(() => firstTableRow.evaluate(row => row.getBoundingClientRect().height)).toBeLessThanOrEqual(33);
  }
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    history.getByRole("button", { name: "엑셀 내려받기", exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("매입_이력.csv");
  const csv = await readFile(await download.path(), "utf8");
  expect(csv.split(/\r?\n/)).toHaveLength(productCount + 1);
  expect(csv).toContain('"대용량 품목 ' + productCount + '"');
  expect(csv).toContain('"대용량 품목 1"');
  expect(csv).toContain("\"'=합성 매입처\"");
  if (width === 1440) await history.getByRole("button", { name: "품목 ↓", exact: true }).click();
  await first.getByRole("button", { name: "대용량 품목 1", exact: true }).click();
  const detail = history.getByRole("region", { name: "대용량 품목 1 매입 이력 상세", exact: true });
  await expect(detail).toContainText("120원");
  await expect(detail.getByRole("button", { name: /정정|삭제/ })).toHaveCount(0);
  await detail.getByRole("button", { name: "상세 닫기", exact: true }).click();
  await expect(detail).toHaveCount(0);
  expect(dateWrites).toEqual([]); expect(writes).toEqual([]); expect(receipts).toEqual([]); expect(pricingCommands).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

// CC-72: 열 정렬 결과 카드 · 저장 방식 선택(라디오) · 새 상품 중복 의심은 줄마다 고른 뒤에만 저장.
for (const width of [1280, 390]) test(`열 정렬 결과 카드와 저장 방식 선택이 열 정렬 위에 보인다 at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await purchaseUpload(page, { count: 3, historyOnlyDefault: true });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품 [1kg],,봉,2026-11-01,150\nERP-2,합성 상품 2 [1kg],,BOX,2026-11-01,250\nERP-3,합성 상품 3 [1kg],,EA,2026-11-01,350\n");
  const preview = page.getByRole("region", { name: "업로드 적용일과 단가 확인" });
  for (const source of ["합성 상품 [1kg]", "합성 상품 2 [1kg]", "합성 상품 3 [1kg]"]) await expect(preview.getByRole("cell", { name: source, exact: true })).toBeVisible();
  for (const unit of ["봉", "BOX", "EA"]) await expect(preview.getByRole("cell", { name: unit, exact: true }).first()).toBeVisible();
  await expect(preview.getByRole("cell", { name: "1kg", exact: true }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const history = page.getByRole("radio", { name: "이력만 저장", exact: true });
  const current = page.getByRole("radio", { name: "현재 매입가 변경", exact: true });
  await expect(current).toBeChecked();
  await expect(page.getByRole("button", { name: "② 열 확인하고 상품 연결 (현재 매입가 변경)" })).toBeVisible();
  await history.check();
  await expect(page.getByRole("button", { name: "② 열 확인하고 상품 연결 (이력만 저장)" })).toBeVisible();
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "열 정렬 완료 · 이력만 3행" })).toContainText("다음: ③ 저장");
});

test("열 정렬 결과가 0건이면 이유를 빨간 안내로 보여 준다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await purchaseUpload(page, { historyOnlyDefault: true });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nZZ-9,전혀없는상품,9kg,통,2026-11-01,150\n");
  await page.getByRole("radio", { name: "이력만 저장", exact: true }).check();
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await expect(page.getByRole("alert").filter({ hasText: "저장할 줄이 0건입니다" })).toContainText("매입처 열 · 품목 열을 확인하세요");
});

test("재시도 가능한 매입처 연결 실패는 파일을 유지하고 남은 연결을 다시 시도한다 at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await purchaseUpload(page, { failFirstLink: true, historyOnlyDefault: true });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,매입처,구매일,단가\nERP-1,합성 상품 [1kg],,봉,합성 매입처,2026-11-01,150\n");
  await page.getByRole("radio", { name: "이력만 저장", exact: true }).check();
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await expect(page.getByRole("alert").filter({ hasText: "합성 연결 시간 초과" })).toContainText("② 열 확인하고 상품 연결을 다시 누르면 남은 연결부터 재시도합니다");
  await expect(page.getByRole("region", { name: "업로드 적용일과 단가 확인" }).getByRole("cell", { name: "합성 상품 [1kg]", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "열 정렬 완료 · 이력만 1행" })).toContainText("매입처 연결 1개");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const mode of ["이력만 저장", "현재 매입가 변경"] as const) test(`저장 전 확인표에서 빈 단위를 채워 ${mode} payload에 보낸다 at 390px`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const { dateWrites } = await purchaseUpload(page, { blankUnit: true, historyOnlyDefault: true });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품,1kg,,2026-11-07,150\n");
  await page.getByRole("radio", { name: mode, exact: true }).check();
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await expect(review).toContainText("단위 미기재 1행을 이 화면에서 채워 주세요");
  await expect(review.getByRole("cell", { name: "합성 상품", exact: true }).first()).toBeVisible();
  if (mode === "현재 매입가 변경") await expect(review.getByRole("status")).toContainText("원본 2행 · 합성 상품 · 매입 미기재 → 판매 미지정");
  await review.getByLabel("2행 단위", { exact: true }).fill("BOX");
  await expect(review.getByLabel("2행 단위", { exact: true })).toHaveValue("BOX");
  if (mode === "이력만 저장") await expect(review.getByText(/단위 확인 필요/)).toHaveCount(0);
  await page.getByRole("button", { name: /^③ 저장/ }).click();
  await confirmPurchasePriceJumps(page);
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect.poll(() => dateWrites.length).toBe(1);
  expect(dateWrites[0].rows[0]).toMatchObject({ unit: "BOX", priceSelected: mode === "현재 매입가 변경" });
  await page.getByRole("button", { name: "매입 이력", exact: true }).click();
  await expect(page.getByRole("heading", { name: "매입 이력", exact: true }).locator("xpath=ancestor::section[1]")).toContainText("1kg · BOX");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("현재가 충돌 선택 뒤 같은 상품으로 다시 매칭되는 단위 변경은 저장한다 at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const { dateWrites } = await purchaseUpload(page, { historyOnlyDefault: true });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품,1kg,봉,2026-11-01,150\nERP-1,합성 상품,1kg,봉,2026-11-01,220\n");
  await page.getByRole("radio", { name: "현재 매입가 변경", exact: true }).check();
  await page.getByRole("region", { name: "상이 단가 선택", exact: true }).getByRole("button", { name: /^원본 3행/ }).click();
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await review.getByLabel("2행 단위", { exact: true }).fill("BOX");
  await expect(review.getByRole("alert")).toHaveCount(0);
  await page.getByRole("button", { name: /^③ 저장/ }).click();
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect.poll(() => dateWrites.length).toBe(1);
  expect(dateWrites[0].rows).toHaveLength(2);
  expect(dateWrites[0].rows.find(row => row.selectedSourceRowNumber === 2)).toMatchObject({ unit: "BOX", priceSelected: false, unitPrice: 150 });
  expect(dateWrites[0].rows.find(row => row.selectedSourceRowNumber === 3)).toMatchObject({ priceSelected: true, unitPrice: 220 });
});

for (const width of [1440, 390]) test(`단위 미확인 행은 서버 환산 확인과 다음 행동을 안내한다 at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const { dateWrites } = await purchaseUpload(page, { historyOnlyDefault: true });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품,1kg,BOX,2026-11-07,150\n");
  await page.getByRole("radio", { name: "현재 매입가 변경", exact: true }).check();
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await expect(review.getByRole("status")).toContainText("원본 2행 · 합성 상품 · 매입 BOX → 판매 봉");
  await expect(review.getByRole("status")).toContainText("서버에서 검증된 환산이 없으면 원본 이력만 저장하고 현재 매입가는 보류합니다");
  await expect(review.getByRole("status")).toContainText("상품관리에서 환산을 확인한 뒤 다시 반영해 주세요");
  await page.getByRole("button", { name: /^③ 저장/ }).click();
  await confirmPurchasePriceJumps(page);
  await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect.poll(() => dateWrites.length).toBe(1);
  expect(dateWrites[0].rows).toMatchObject([{ selectedSourceRowNumber: 2, unit: "BOX", priceSelected: true, priceHeld: false }]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("이번 업로드 초기화 뒤 같은 파일을 다시 골라도 단위 선택이 남지 않는다 at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await purchaseUpload(page, { blankUnit: true, historyOnlyDefault: true });
  const csv = "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품,1kg,,2026-11-01,150\n";
  await selectPurchaseCsv(page, csv);
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  let review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await review.getByRole("checkbox", { name: "2행 단위 입력 선택", exact: true }).check();
  await review.getByRole("button", { name: "이번 업로드 초기화", exact: true }).click();
  await page.getByRole("dialog", { name: "확인 내용 초기화", exact: true }).getByRole("button", { name: "초기화", exact: true }).click();
  await expect(review).toHaveCount(0);
  await selectPurchaseCsv(page, csv);
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  review = page.getByRole("region", { name: "저장 전 적용일 확인" });
  await expect(review.getByRole("checkbox", { name: "2행 단위 입력 선택", exact: true })).not.toBeChecked();
});

test("괄호 용량과 이중 대괄호 원문을 확인표에서 잃지 않는다 at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await purchaseUpload(page, { historyOnlyDefault: true });
  await selectPurchaseCsv(page, "품목,단가,구매일\n합성치킨스탁(가상 1.2KG*6EA),100,2026-11-01\n\"합성토마토소스(가상,대상)\",200,2026-11-01\n합성고추장[14KG] [[14kg]],300,2026-11-01\n");
  const preview = page.getByRole("region", { name: "업로드 적용일과 단가 확인" });
  for (const source of ["합성치킨스탁(가상 1.2KG*6EA)", "합성토마토소스(가상,대상)", "합성고추장[14KG] [[14kg]]"]) {
    await expect(preview.getByRole("cell", { name: source, exact: true })).toBeVisible();
  }
  await expect(preview.getByRole("cell", { name: "가상 1.2KG*6EA", exact: true })).toBeVisible();
  await expect(preview.getByRole("cell", { name: "14KG", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const width of [1440, 390]) test(`new Excel template uploads to a dated save without touching column mapping at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const { dateWrites } = await purchaseUpload(page);
  await selectPurchaseCsv(page, `${buildPurchaseTemplateCsv()}
"ERP-1","합성 상품","1kg","봉","","300","2026-11-07","2"
`);
  await expect(page.getByRole("region", { name: "업로드 적용일과 단가 확인" })).toContainText("행별 적용일");
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await (await saveReviewButton(page, 1)).click();
  await page.getByRole("region", { name: "저장 전 적용일 확인" }).getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect.poll(() => dateWrites.length).toBe(1);
  expect(dateWrites[0].rows.map(row => [row.priceDate, row.unitPrice, row.quantity])).toEqual([["2026-11-07", 300, 2]]);
});

for (const width of [1440, 390]) test(`same-day price choice survives save-mode and exclude toggles at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await purchaseUpload(page, { historyOnlyDefault: true });
  await page.getByLabel("매입일", { exact: true }).fill("2026-11-09");
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,단가,수량\nERP-1,합성 상품,1kg,봉,150,2\nERP-1,합성 상품,1kg,봉,220,3\nERP-9,합성 다른,1kg,봉,50,1\n");
  const preview = page.getByRole("region", { name: "업로드 적용일과 단가 확인" });
  await page.getByRole("radio", { name: "현재 매입가 변경", exact: true }).check();
  await page.getByRole("region", { name: "상이 단가 선택", exact: true }).getByRole("button", { name: /^원본 3행/ }).click();
  await expect(preview).toContainText("정리 필요 0개");
  await page.getByRole("radio", { name: "이력만 저장", exact: true }).check();
  await page.getByRole("radio", { name: "현재 매입가 변경", exact: true }).check();
  await expect(preview).toContainText("정리 필요 0개");
  await page.getByRole("checkbox", { name: "4행 제외" }).check();
  await expect(preview).toContainText("정리 필요 0개");
  await expect(preview).not.toContainText("선택이 바뀌었어요");
  await page.getByRole("checkbox", { name: "3행 제외" }).check();
  await expect(preview).toContainText("1개 선택이 바뀌었어요");
});

test("dropped-choice notice clears once the price is chosen again at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await purchaseUpload(page, { historyOnlyDefault: true });
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,단가\nERP-1,합성 상품,1kg,봉,150\nERP-1,합성 상품,1kg,봉,220\nERP-1,합성 상품,1kg,봉,230\n");
  const preview = page.getByRole("region", { name: "업로드 적용일과 단가 확인" });
  await page.getByRole("radio", { name: "현재 매입가 변경", exact: true }).check();
  const choices = page.getByRole("region", { name: "상이 단가 선택", exact: true });
  await choices.getByRole("button", { name: /^원본 3행/ }).click();
  await page.getByRole("checkbox", { name: "3행 제외" }).check();
  await expect(preview).toContainText("1개 선택이 바뀌었어요");
  await choices.getByRole("button", { name: /^원본 4행/ }).click();
  await expect(preview).not.toContainText("선택이 바뀌었어요");
});

test("blocked buttons say why in text and jump to the fix at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await purchaseUpload(page);
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,단가\nERP-1,합성 상품,1kg,봉,150\nERP-1,합성 상품,1kg,봉,220\n");
  await expect(page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ })).toBeEnabled();
  const choices = page.getByRole("region", { name: "상이 단가 선택", exact: true });
  await choices.getByRole("button", { name: /^원본 2행/ }).focus();
  await expect(choices.getByRole("button", { name: /^원본 2행/ })).toBeFocused();
  await choices.getByRole("button", { name: /^원본 3행/ }).click();
  await expect(choices.getByRole("button", { name: /^원본 3행/ })).toHaveAttribute("aria-pressed", "true");
});

test("zero-price rows are held by default and kept as history at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const { dateWrites } = await purchaseUpload(page);
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품,1kg,봉,2026-11-07,0\n");
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  const notice = page.getByRole("status").filter({ hasText: "0원 1행은 기본 보류했습니다" });
  await notice.getByRole("button", { name: "반영하지 않음 확인", exact: true }).click();
  await expect(notice).toHaveCount(0);
  await page.getByRole("button", { name: "③ 저장 전 확인", exact: true }).click();
  await page.getByRole("region", { name: "저장 전 적용일 확인" }).getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
  await expect.poll(() => dateWrites.length).toBe(1);
  expect(dateWrites[0].rows.map(row => [row.unitPrice, row.priceSelected])).toEqual([[0, false]]);
});

for (const width of [1440, 390]) test(`save summary previews changed sale prices and affected documents without writing at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const { writes, dateWrites } = await purchaseUpload(page);
  const productId = "20000000-0000-4000-8000-000000000001";
  let pricePosts = 0;
  let release = () => {};
  const documentsHeld = new Promise<void>(resolve => { release = resolve; });
  await page.route(/\/api\/price-sheets(?:\?|$)/, route => { if (route.request().method() !== "GET") pricePosts++; return route.fulfill({ json: { groups: [], categories: [], defaultMargin: 10, defaultRounding: 10, pendingCount: 0, total: 1, page: 1, pageSize: 50, lastBatch: null, restored: false,
    items: [{ id: productId, name: "합성 상품", category: "", groupId: null, itemMargin: null, cost: 100, price: 110, appliedCost: 100, appliedMargin: 10, appliedRounding: 10, active: true, directPrice: null }] } }); });
  await page.route("**/api/pricing-documents*", async route => {
    await documentsHeld;
    await route.fulfill({ json: { result: { total: 1, items: [{ id: "50000000-0000-4000-8000-000000000001", content: { kind: "sheet", title: "합성 단가표", lines: [{ productId }] }, recalculation: { changedProductCount: 0 } }] }, manager: true } });
  });
  await page.reload();
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품,1kg,봉,2026-11-07,120\n");
  await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
  await page.getByRole("button", { name: "③ 저장 전 확인", exact: true }).click();
  const summary = page.getByRole("region", { name: "저장 요약", exact: true });
  // 문서 목록을 읽는 중에는 0개로 보이면 안 됩니다.
  await expect(summary).toContainText("판매가 바뀜 1품목 · 영향 문서 확인 중…");
  release();
  await expect(summary).toContainText("판매가 바뀜 1품목 · 영향 문서 1개");
  expect(writes).toHaveLength(0); expect(dateWrites).toHaveLength(0); expect(pricePosts).toBe(0);
});

test("저장 상태가 파일을 읽는 중에 도착해도 기본 저장 방식은 현재 매입가 변경이다", async ({ page }) => {
  // 파일 읽기를 붙잡아, 그사이에 날짜별 저장 상태가 도착하는 순서를 만듭니다.
  await page.addInitScript(() => {
    const read = File.prototype.arrayBuffer;
    const gate = new Promise<void>(resolve => { (window as unknown as { releaseFile: () => void }).releaseFile = resolve; });
    File.prototype.arrayBuffer = async function () { await gate; return read.call(this); };
  });
  await purchaseUpload(page, { historyOnlyDefault: true });
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/price-sheets/costs/date-batches*", async route => { await held; await route.fallback(); });
  await page.reload();
  await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,구매일,단가\nERP-1,합성 상품,1kg,봉,2026-11-07,120\n");
  const status = page.waitForResponse(response => response.url().includes("/costs/date-batches"));
  release();
  await (await status).finished();
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 200)));
  await page.evaluate(() => (window as unknown as { releaseFile: () => void }).releaseFile());
  await expect(page.getByLabel("현재 매입가 변경", { exact: true })).toBeChecked();
});

for (const width of [390, 1440]) test(`매입 열 직접 선택 복구 ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const { writes, receipts, dateWrites } = await purchaseUpload(page);
  await selectPurchaseCsv(page, "품목 코드,품명,임의값,합계\n00017,합성열상품,450,900\n");
  const mapper = page.locator("#purchase-mapping");
  await expect(mapper.getByLabel("A열 항목")).toHaveValue("code");
  await expect(mapper.getByLabel("C열 항목")).toHaveValue("");
  const align = page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ });
  await expect(align).toBeDisabled();
  await expect(mapper.getByText(/필수 항목을 골라 주세요: 단가/)).toBeVisible();
  await mapper.getByLabel("C열 항목").selectOption("cost");
  await expect(align).toBeEnabled();
  const row = mapper.getByRole("row").filter({ hasText: "합성열상품" });
  await expect(row.getByRole("cell", { name: "450", exact: true })).toBeVisible();
  await expect(row.getByRole("cell", { name: "00017", exact: true })).toBeVisible();
  await mapper.getByLabel("C열 항목").selectOption("");
  await expect(align).toBeDisabled();
  await mapper.getByLabel("C열 항목").selectOption("cost");
  await expect(align).toBeEnabled();
  expect([...writes, ...receipts, ...dateWrites]).toHaveLength(0);
});

for (const width of [390, 1440]) {
  for (const mixedTax of [false, true]) test(`ERP-05 세액 ${mixedTax ? "혼합" : "전부 0"} 과세 출처 ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { dateWrites } = await purchaseUpload(page, { count: 2, taxMaster: true });
    await selectPurchaseCsv(page, [
      "ERP 코드,품목,규격,단위,매입처,구매일,단가,수량,부가세",
      "ERP-1,합성 상품,1kg,봉,합성 매입처,2026-11-07,110,1,0",
      `ERP-2,합성 상품 2,1kg,봉,합성 매입처,2026-11-07,120,1,${mixedTax ? 12 : 0}`,
    ].join("\n"));
    await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
    await (await saveReviewButton(page, 2)).click();
    await confirmPurchasePriceJumps(page);
    await page.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
    await expect.poll(() => dateWrites.length).toBe(1);
    expect(dateWrites[0].rows.map(row => [row.selectedSourceRowNumber, row.taxType])).toEqual([
      [2, mixedTax ? "exempt" : "taxable"], [3, mixedTax ? "taxable" : "exempt"],
    ]);
  });

  test(`ERP-05 신규 상품 과세 결정 전 등록 차단 ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { dateWrites, registration } = await purchaseUpload(page, { newProducts: true });
    await selectPurchaseCsv(page, "ERP 코드,품목,규격,단위,매입처,구매일,단가,수량,부가세\nNEW-1,합성 신규,1kg,봉,합성 매입처,2026-11-07,110,1,0\n");
    await page.getByRole("button", { name: /^② 열 확인하고 상품 연결/ }).click();
    const tax = page.getByRole("combobox", { name: "1행 과세", exact: true });
    await expect(tax).toBeVisible();
    await page.getByRole("button", { name: /^③ 저장/ }).click();
    const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
    const blockers = review.locator('section[aria-label="저장 차단 오류 행"]');
    const confirm = review.getByRole("button", { name: "확인한 날짜로 저장", exact: true });
    await expect(blockers).toContainText("원본 2행 · 합성 신규 · 오류 열 과세 구분 · 과세 구분 입력 필요");
    await expect(confirm).toBeDisabled();
    expect(registration).toEqual({ imports: 0, standards: 0 });
    expect(dateWrites).toHaveLength(0);
    await tax.selectOption("taxable");
    await expect(tax).toHaveValue("taxable");
    await expect(blockers).toHaveCount(0);
    await expect(confirm).toBeEnabled();
  });
}
