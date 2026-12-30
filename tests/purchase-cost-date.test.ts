import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { buildPurchaseSheet, parsePurchaseLines, suggestPurchaseMapping } from "../domains/pricing/purchase-import";
import { purchaseRowHolds, buildPurchaseDateRows, holdFuturePrices, holdUnitMismatchedPrices, validPurchaseDateRows } from "../domains/pricing/purchase-cost-date";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), db: vi.fn(), manage: vi.fn(), feature: vi.fn(), legacy: vi.fn(), legacySave: vi.fn(), legacyRestore: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.auth }));
vi.mock("../lib/store", () => ({ supabaseRequest: mocks.db }));
vi.mock("@/domains/pricing/access", () => ({ canManagePriceSheets: mocks.manage }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.feature }));
vi.mock("@/lib/pricing/feature", () => ({ priceSheetsEnabled: () => true }));
vi.mock("@/application/pricing/update-purchase-cost", () => ({ updatePurchaseCosts: () => ({ save: mocks.legacy }) }));
vi.mock("@/lib/pricing/purchase-cost-repository", () => ({ purchaseCostRepository: {} }));
vi.mock("@/lib/pricing/purchase-cost-batch", () => ({
  latestPurchaseCostBatch: vi.fn(), purchaseCostBatchEnabled: () => true, purchaseCostBatchError: () => "실패",
  restorePurchaseCostBatch: mocks.legacyRestore, savePurchaseCostBatch: mocks.legacySave,
  validPurchaseCostBatchValue: (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0
}));
import { POST as legacyPOST } from "../app/api/price-sheets/costs/route";
import { GET, POST } from "../app/api/price-sheets/costs/date-batches/route";
const companyId = "00000000-0000-4000-8000-000000000001";
const batchId = "30000000-0000-4000-8000-000000000001";
const productId = (index: number) => `20000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;
function fixture(count = 3417, products = 745) {
  const source = Array.from({ length: count }, (_, index) => [`ERP-${index % products + 1}`, `합성 상품 ${index % products + 1}`, "봉", "2026-11-07", 300, index + 1, (index + 1) * 300, (index + 1) * 30, (index + 1) * 330]);
  const sheet = buildPurchaseSheet([["ERP 코드", "품목", "단위", "구매일", "단가", "수량", "공급가액", "부가세", "합계"], ...source]);
  return parsePurchaseLines(sheet, suggestPurchaseMapping(sheet), "excluded").lines.map((line, index) => ({ ...line, productId: productId(index % products) }));
}
const url = `https://example.test/api/price-sheets/costs/date-batches?companyId=${companyId}`;
const post = (body: unknown, origin?: string) => POST(new NextRequest(url, { method: "POST", body: JSON.stringify(body), headers: origin ? { origin } : {} }));
const payload = () => ({ action: "save", companyId, batchId, receiptDate: "2026-11-07", fileName: "합성.csv", rows: buildPurchaseDateRows(fixture(1, 1), [2], []) });
beforeEach(() => {
  vi.clearAllMocks(); vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", undefined); vi.stubEnv("FEATURE_PURCHASE_IMPORT_RECOVERY_COMPANY_IDS", undefined);
  mocks.auth.mockResolvedValue({ ok: true, companyId, customerSession: { name: "대표", workspaceRole: "owner" } });
  mocks.manage.mockReturnValue(true); mocks.feature.mockReturnValue(true);
  mocks.db.mockImplementation(async (path: string) => path.includes("purchase_price_date=is.null") ? [] : path.startsWith("product_catalog?") ? [{ id: productId(0), sales_unit: "봉" }] : { batchId, recalcRunId: null, status: "completed", rowCount: 1, historyOnlyProductCount: 0 });
});
afterEach(() => vi.unstubAllEnvs());
it("stores recovery rows without requiring a purchase batch id and keeps the company scope", async () => {
  vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", companyId);
  vi.stubEnv("FEATURE_PURCHASE_IMPORT_RECOVERY_COMPANY_IDS", companyId);
  const recoveryId = "40000000-0000-4000-8000-000000000001";
  mocks.db.mockResolvedValueOnce([{ id: recoveryId, source_file_name: "합성.csv", source_sheet_name: "Sheet1", source_headers: ["품목"], source_row_number: 98,
    raw_values: ["반품"], error_columns: ["상품 연결"], reasons: ["연결 필요"], status: "pending", created_at: "2026-12-11T00:00:00Z" }]).mockResolvedValueOnce([]);
  const response = await post({ action: "save-recovery", companyId, sourceDigest: "a".repeat(64), recoveryRows: [{ sourceFileName: "합성.csv", sourceSheetName: "Sheet1",
    sourceHeaders: ["품목"], sourceRowNumber: 98, rawValues: ["반품"], errorColumns: ["상품 연결"], reasons: ["연결 필요"] }] });
  expect(response.status).toBe(200);
  expect(mocks.db.mock.calls[0][0]).toContain("on_conflict=company_id,source_digest,source_row_number");
  expect(JSON.parse(mocks.db.mock.calls[0][1].body)[0]).toMatchObject({ company_id: companyId, source_row_number: 98, status: "pending" });
});

it("does not expose another company's recovery rows", async () => {
  vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", companyId);
  vi.stubEnv("FEATURE_PURCHASE_IMPORT_RECOVERY_COMPANY_IDS", companyId);
  mocks.auth.mockResolvedValueOnce({ ok: true, companyId: "00000000-0000-4000-8000-000000000099", customerSession: { name: "다른 회사", workspaceRole: "owner" } });
  const response = await GET(new NextRequest(`${url}&recovery=pending`));
  expect(response.status).toBe(401);
  expect(mocks.db).not.toHaveBeenCalled();
});
it("cannot resolve a recovery row with a batch that did not store it", async () => {
  vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", companyId);
  vi.stubEnv("FEATURE_PURCHASE_IMPORT_RECOVERY_COMPANY_IDS", companyId);
  mocks.db.mockResolvedValueOnce([{ id: batchId, status: "completed", rows: [] }]);
  const response = await post({ action: "resolve-recovery", companyId, batchId, recoveryIds: ["40000000-0000-4000-8000-000000000001"] });
  expect(response.status).toBe(200); expect(await response.json()).toEqual({ resolved: 0 });
  expect(mocks.db).toHaveBeenCalledTimes(1);
});

it("idempotently confirms a recovery row already resolved by the completed batch", async () => {
  vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", companyId);
  vi.stubEnv("FEATURE_PURCHASE_IMPORT_RECOVERY_COMPANY_IDS", companyId);
  const recoveryId = "40000000-0000-4000-8000-000000000001";
  mocks.db.mockResolvedValueOnce([{ id: batchId, status: "completed", rows: [{ recoveryId }] }]).mockResolvedValueOnce([{ id: recoveryId }]);
  const response = await post({ action: "resolve-recovery", companyId, batchId, recoveryIds: [recoveryId] });
  expect(response.status).toBe(200); expect(await response.json()).toEqual({ resolved: 1 });
  expect(mocks.db.mock.calls[1][0]).toContain("status=eq.resolved");
  expect(mocks.db.mock.calls).toHaveLength(2);
  expect(mocks.db.mock.calls[1][0]).toContain(`resolved_batch_id=eq.${batchId}`);
});
it("passes 3417 original transactions and amounts to one RPC with 745 price selections", async () => {
  const lines = fixture();
  const rows = buildPurchaseDateRows(lines, lines.slice(0, 745).map(line => line.rowNumber), []);
  expect(rows).toHaveLength(3417); expect(rows.filter(row => row.priceSelected)).toHaveLength(745);
  rows.forEach((row, index) => expect(row).toMatchObject({ productId: productId(index % 745), selectedSourceRowNumber: index + 2,
    quantity: index + 1, supplyAmount: (index + 1) * 300, vatAmount: (index + 1) * 30, totalAmount: (index + 1) * 330, rawValues: lines[index].raw }));
  vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", companyId);
  mocks.db.mockImplementation(async (path: string, options?: { body: string }) => {
    if (path.startsWith("product_catalog?")) return Array.from({ length: 745 }, (_, index) => ({ id: productId(index), sales_unit: "봉" }));
    const rpc = JSON.parse(options!.body); expect(rpc.p_rows).toEqual(rows); expect(rpc.p_company).toBe(companyId);
    return { batchId, recalcRunId: null, status: "completed", rowCount: 3417, historyOnlyProductCount: 0 };
  });
  const response = await post({ ...payload(), rows });
  expect(response.status).toBe(200); expect(await response.json()).toMatchObject({ rowCount: 3417, status: "completed" });
  expect(mocks.db.mock.calls.filter(([path]) => path.startsWith("rpc/"))).toHaveLength(1);
  expect(mocks.db.mock.calls.at(-1)?.[0]).toBe("rpc/save_purchase_cost_date_batch_v2");
});
it.each([0.3, 0.25, 1.5])("forwards source unit price independently of decimal quantity %s", (quantity) => {
  const unitPrice = 39000;
  const sheet = buildPurchaseSheet([
    ["ERP 코드", "품목", "단위", "구매일", "단가", "수량", "공급가액"],
    ["ERP-1", "합성 채소", "KG", "2026-11-18", unitPrice, quantity, unitPrice * quantity]
  ]);
  const line = { ...parsePurchaseLines(sheet, suggestPurchaseMapping(sheet), "excluded").lines[0], productId: productId(0) };
  const row = buildPurchaseDateRows([line], [line.rowNumber], [])[0];

  expect(row).toMatchObject({ quantity, unitPrice, cost: unitPrice, supplyAmount: unitPrice * quantity, priceSelected: true });
  expect(validPurchaseDateRows([row])).toBe(true);
});
it("blocks zero current price while preserving a zero-cost history row when explicitly held", () => {
  const line = { ...fixture(1, 1)[0], cost: 0, rawCost: 0 };
  expect(() => buildPurchaseDateRows([line], [line.rowNumber], [])).toThrow("저장할 원본 거래행");
  const held = buildPurchaseDateRows([line], [], [line.rowNumber]);
  expect(held[0]).toMatchObject({ cost: 0, priceSelected: false, priceHeld: true });
  expect(validPurchaseDateRows(held)).toBe(true);
});
it("keeps future effective rows as history without promoting the selected price early", () => {
  const rows = buildPurchaseDateRows(fixture(1, 1).map(line => ({ ...line, purchaseDate: "2099-11-20" })), [2], []);
  expect(holdFuturePrices(rows, "2026-11-21")).toMatchObject([{ priceDate: "2099-11-20", priceSelected: false, priceHeld: true }]);
});
it("keeps a linked return raw row without promoting its price", () => {
  const line = { ...fixture(1, 1)[0], quantity: -48, supplyAmount: -14_400, vatAmount: -1_440, totalAmount: -15_840,
    raw: ["RETURN-1", "반품 상품", "-48", "-14400", "-1440", "-15840"] };
  const [row] = buildPurchaseDateRows([line], [line.rowNumber], []);
  expect(row).toMatchObject({ quantity: -48, supplyAmount: -14_400, vatAmount: -1_440, totalAmount: -15_840,
    priceSelected: false, priceHeld: true, rawValues: ["RETURN-1", "반품 상품", "-48", "-14400", "-1440", "-15840"] });
  expect(validPurchaseDateRows([row])).toBe(true);
});
it("follows the master unit for a blank unit, holds unverified units and accepts confirmed conversion contracts", () => {
  const [row] = buildPurchaseDateRows(fixture(1, 1), [2], []);
  const salesUnits = new Map([[row.productId, "BOX"]]);
  // 12/30 대표: 마스터 상품에 연결된 줄은 단위가 비어 있으면 마스터 단위를 쓴다.
  expect(holdUnitMismatchedPrices([{ ...row, unit: "" }], salesUnits)[0]).toMatchObject({ priceSelected: true, priceHeld: false });
  expect(holdUnitMismatchedPrices([row], salesUnits)[0]).toMatchObject({ priceSelected: false, priceHeld: true });
  expect(holdUnitMismatchedPrices([{ ...row, supplierProductId: "supplier" }], salesUnits, new Set([`${row.productId}|supplier`]))[0]).toMatchObject({ priceSelected: true, priceHeld: false });
  expect(holdUnitMismatchedPrices([row], salesUnits, new Set(), new Set([`${row.productId}|봉`]))[0]).toMatchObject({ priceSelected: true, priceHeld: false });
});
it("treats a blank unit as the linked master unit", () => {
  const [row] = buildPurchaseDateRows(fixture(1, 1), [2], []);
  const hold = (salesUnit: string, unit = "") => holdUnitMismatchedPrices([{ ...row, unit }], new Map([[row.productId, salesUnit]]))[0].priceHeld;
  expect([hold("EA"), hold("ea"), hold("개")]).toEqual([false, false, false]);
  expect([hold("KG"), hold("BOX"), hold(""), hold("EA", "BOX")]).toEqual([false, false, true, true]);
});
it("requires explicit selection or hold for each of 188 conflicting groups", () => {
  const lines = fixture(376, 188).map((line, index) => ({ ...line, cost: index < 188 ? 150 : 220 }));
  expect(() => buildPurchaseDateRows(lines, [], [])).toThrow();
  const rows = buildPurchaseDateRows(lines, lines.slice(0, 178).map(line => line.rowNumber), lines.slice(178, 188).map(line => line.rowNumber));
  expect(rows).toHaveLength(376); expect(rows.filter(row => row.priceSelected)).toHaveLength(178); expect(rows.filter(row => row.priceHeld)).toHaveLength(10);
  expect(validPurchaseDateRows(rows)).toBe(true);
  expect(() => buildPurchaseDateRows(lines, [2], [2])).toThrow();
  expect(() => buildPurchaseDateRows([{ ...lines[0], productId: undefined }], [2], [])).toThrow();
});
it("defaults OFF before auth, schema reads and save/restore RPCs", async () => {
  expect((await GET(new NextRequest(url))).status).toBe(404);
  expect((await post(payload())).status).toBe(404);
  expect((await post({ action: "restore", companyId, batchId })).status).toBe(404);
  expect(mocks.auth).not.toHaveBeenCalled(); expect(mocks.db).not.toHaveBeenCalled();
});
it("scopes latest-batch reads and restores only through the single v2 RPC", async () => {
  vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", companyId);
  mocks.db.mockResolvedValueOnce([{ id: batchId, status: "completed", recalc_run_id: null, row_count: 1, history_only_product_count: 0 }]);
  expect(await (await GET(new NextRequest(url))).json()).toMatchObject({ enabled: true, purchaseDocumentsEnabled: false, latestBatch: { id: batchId } });
  expect(mocks.db.mock.calls[0][0]).toContain(`company_id=eq.${companyId}`);
  mocks.db.mockResolvedValueOnce({ batchId, status: "restored" });
  expect(await (await post({ action: "restore", companyId, batchId })).json()).toEqual({ batchId, status: "restored" });
  expect(mocks.db.mock.calls.at(-1)?.[0]).toBe("rpc/restore_purchase_cost_date_batch_v2");
});
it("keeps retry batch IDs and never chains a second write after RPC failure", async () => {
  vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", companyId);
  const input = payload(); await post(input); await post(input);
  const writes = mocks.db.mock.calls.filter(([path]) => path.startsWith("rpc/")); expect(writes[0]).toEqual(writes[1]);
  mocks.db.mockImplementation(async (path: string) => { if (path.startsWith("product_catalog?")) return [{ id: productId(0), sales_unit: "봉" }]; throw new Error("recalculation failed"); });
  expect((await post(input)).status).toBe(409);
  expect(mocks.db.mock.calls.filter(([path]) => path.startsWith("rpc/"))).toHaveLength(3);
});
it("rejects wrong company, staff, cross-origin and malformed rows before DB access", async () => {
  vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", companyId);
  mocks.auth.mockResolvedValueOnce({ ok: true, companyId: "other" }); expect((await post(payload())).status).toBe(401);
  mocks.manage.mockReturnValueOnce(false); expect((await post(payload())).status).toBe(403);
  expect((await post(payload(), "https://evil.test")).status).toBe(403);
  const input = payload();
  for (const body of [{ ...input, rows: [...input.rows, ...input.rows] }, { ...input, rows: Array(5001).fill(input.rows[0]) }, { ...input, rows: [{ ...input.rows[0], priceSelected: false }] }, { ...input, receiptDate: "2026-02-30" }, { ...input, rows: [{ ...input.rows[0], companyId: "other" }] }]) expect((await post(body)).status).toBe(400);
  expect(mocks.db).not.toHaveBeenCalled();
});
it("holds only the mismatched-unit current price and preserves the receipt in the atomic write", async () => {
  vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", companyId);
  mocks.db.mockResolvedValueOnce([{ id: productId(0), sales_unit: "BOX" }]).mockResolvedValueOnce([]).mockResolvedValueOnce({ batchId, recalcRunId: null, status: "completed", rowCount: 1, historyOnlyProductCount: 1 });
  expect((await post(payload())).status).toBe(200);
  const write = mocks.db.mock.calls.find(([path]) => path.startsWith("rpc/"));
  expect(JSON.parse(write?.[1].body).p_rows[0]).toMatchObject({ selectedSourceRowNumber: 2, unit: "봉", priceSelected: false, priceHeld: true });
});
it("keeps a blank-unit current price at the API boundary because the linked master unit applies", async () => {
  vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", companyId);
  mocks.db.mockResolvedValueOnce([{ id: productId(0), sales_unit: "봉" }]).mockResolvedValueOnce({ batchId, recalcRunId: null, status: "completed", rowCount: 1, historyOnlyProductCount: 1 });
  const input = payload();
  const response = await post({ ...input, rows: [{ ...input.rows[0], unit: "" }] });
  expect(response.status).toBe(200);
  const write = mocks.db.mock.calls.find(([path]) => path.startsWith("rpc/"));
  expect(JSON.parse(write?.[1].body).p_rows[0]).toMatchObject({ unit: "", priceSelected: true, priceHeld: false });
});
it("keeps a different-unit current price when its supplier conversion is confirmed", async () => {
  vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", companyId);
  const input = payload(), supplierProductId = "40000000-0000-4000-8000-000000000001";
  mocks.db.mockResolvedValueOnce([{ id: productId(0), sales_unit: "BOX" }])
    .mockResolvedValueOnce([{ product_catalog_id: productId(0), supplier_product_id: supplierProductId, purchase_to_sales_ratio: 10, conversion_confirmed: true }])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce({ batchId, recalcRunId: null, status: "completed", rowCount: 1, historyOnlyProductCount: 0 });
  expect((await post({ ...input, rows: [{ ...input.rows[0], supplierProductId, supplierCost: input.rows[0].cost }] })).status).toBe(200);
  const write = mocks.db.mock.calls.find(([path]) => path.startsWith("rpc/"));
  expect(JSON.parse(write?.[1].body).p_rows[0]).toMatchObject({ priceSelected: true, priceHeld: false });
});
it("keeps a different-unit current price when its product unit conversion is confirmed", async () => {
  vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", companyId);
  mocks.db.mockResolvedValueOnce([{ id: productId(0), sales_unit: "BOX" }])
    .mockResolvedValueOnce([{ product_catalog_id: productId(0), unit_name: "봉", base_quantity: 10, is_confirmed: true }])
    .mockResolvedValueOnce({ batchId, recalcRunId: null, status: "completed", rowCount: 1, historyOnlyProductCount: 0 });
  expect((await post(payload())).status).toBe(200);
  const write = mocks.db.mock.calls.find(([path]) => path.startsWith("rpc/"));
  expect(JSON.parse(write?.[1].body).p_rows[0]).toMatchObject({ priceSelected: true, priceHeld: false });
});
it("holds a future selected price at the API boundary while preserving its receipt row", async () => {
  vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", companyId);
  mocks.db.mockResolvedValueOnce([{ id: productId(0), sales_unit: "봉" }]).mockResolvedValueOnce({ batchId, recalcRunId: null, status: "completed", rowCount: 1, historyOnlyProductCount: 1 });
  const input = payload();
  const response = await post({ ...input, rows: [{ ...input.rows[0], priceDate: "2099-11-20" }] });
  expect(response.status).toBe(200);
  const write = mocks.db.mock.calls.find(([path]) => path.startsWith("rpc/"));
  expect(JSON.parse(write?.[1].body).p_rows[0]).toMatchObject({ priceDate: "2099-11-20", priceSelected: false, priceHeld: true });
});

it("normalizes equal-price selections to one marker and preserves blank source units", () => {
  const lines = fixture(4, 1).map(line => ({ ...line, unit: "" }));
  const rows = buildPurchaseDateRows(lines, lines.map(line => line.rowNumber), []);
  expect(rows).toHaveLength(4); expect(rows.filter(row => row.priceSelected)).toHaveLength(1);
  expect(rows[0].selectedSourceRowNumber).toBe(2);
  expect(rows.every(row => row.unit === "")).toBe(true);
  expect(validPurchaseDateRows(rows)).toBe(true);
});

it("rejects an oversized raw-value payload before auth or DB access", async () => {
  const rows = buildPurchaseDateRows(fixture(3, 1), [2], []).map(row => ({ ...row, rawValues: Array(200).fill("X".repeat(10000)) }));
  expect((await post({ ...payload(), rows })).status).toBe(413);
  expect(mocks.auth).not.toHaveBeenCalled(); expect(mocks.db).not.toHaveBeenCalled();
});

it("keeps v1's 100-change limit OFF and blocks all legacy writes during date rollout", async () => {
  const legacy = (body: unknown) => legacyPOST(new NextRequest("https://example.test/api/price-sheets/costs", { method: "POST", body: JSON.stringify(body) }));
  const changes = Array.from({ length: 101 }, () => ({ productId: productId(0), cost: 200, expectedCost: 100 }));
  expect((await legacy({ action: "save-batch", companyId, batchId, changes })).status).toBe(400);
  expect(mocks.legacySave).not.toHaveBeenCalled();
  vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", companyId);
  for (const body of [{ companyId, changes }, { action: "save-batch", companyId, batchId, changes: changes.slice(0, 1) }, { action: "restore-batch", companyId, batchId }]) expect((await legacy(body)).status).toBe(409);
  expect(mocks.legacy).not.toHaveBeenCalled(); expect(mocks.legacySave).not.toHaveBeenCalled(); expect(mocks.legacyRestore).not.toHaveBeenCalled(); expect(mocks.db).not.toHaveBeenCalled();
});

it("requires an expected price for an explicit undated-current replacement", () => {
  const row = payload().rows[0];
  expect(validPurchaseDateRows([{ ...row, replaceUndatedCurrent: true }])).toBe(false);
  expect(validPurchaseDateRows([{ ...row, replaceUndatedCurrent: true, expectedPurchasePrice: 100 }])).toBe(true);
  expect(validPurchaseDateRows([{ ...row, priceSelected: false, priceHeld: true, replaceUndatedCurrent: true, expectedPurchasePrice: 100 }])).toBe(false);
});

it("forwards the explicit expected price and reports stale-current cancellation without another write", async () => {
  vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", companyId);
  mocks.db.mockImplementation(async (path: string) => {
    if (path.startsWith("product_catalog?")) return [{ id: productId(0), sales_unit: "봉", purchase_price: 150, purchase_price_date: null }];
    throw new Error("purchase_cost_date_expected_price_changed");
  });
  const input = payload();
  const response = await post({ ...input, rows: [{ ...input.rows[0], replaceUndatedCurrent: true, expectedPurchasePrice: 100 }] });
  expect(response.status).toBe(409); expect((await response.json()).message).toContain("화면 전체를 새로고침");
  const writes = mocks.db.mock.calls.filter(([path]) => path.startsWith("rpc/"));
  expect(writes).toHaveLength(1);
  expect(JSON.parse(writes[0][1].body).p_rows[0]).toMatchObject({ replaceUndatedCurrent: true, expectedPurchasePrice: 100 });
});

it("recovers the exact pending batch in company scope even if a newer batch exists", async () => {
  vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", companyId);
  mocks.db.mockResolvedValueOnce([{ id: batchId, status: "completed", recalc_run_id: null, row_count: 2, history_only_product_count: 1 }]);
  const result = await GET(new NextRequest(`${url}&batchId=${batchId}`));
  expect(await result.json()).toMatchObject({ batch: { id: batchId, rowCount: 2, historyOnlyProductCount: 1 } });
  expect(mocks.db).toHaveBeenCalledTimes(1);
  expect(mocks.db.mock.calls[0][0]).toContain(`company_id=eq.${companyId}&id=eq.${batchId}`);
});

it("automatically holds an unconfirmed multipack price while preserving receipt history", async () => {
  vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", companyId);
  mocks.db.mockResolvedValueOnce([{ id: productId(0), sales_unit: null, purchase_to_sales_ratio: 10 }]).mockResolvedValueOnce([]).mockResolvedValueOnce({ batchId, recalcRunId: null, status: "completed", rowCount: 1, historyOnlyProductCount: 1 });
  const response = await post(payload());
  expect(response.status).toBe(200);
  expect(JSON.parse(mocks.db.mock.calls.at(-1)?.[1].body).p_rows[0]).toMatchObject({ priceSelected: false, priceHeld: true });
  mocks.db.mockResolvedValueOnce([{ id: productId(0), sales_unit: null, purchase_to_sales_ratio: 10 }]);
  const input = payload();
  expect((await post({ ...input, rows: [{ ...input.rows[0], priceSelected: false, priceHeld: true }] })).status).toBe(200);
  expect(mocks.db.mock.calls.at(-1)?.[0]).toBe("rpc/save_purchase_cost_date_batch_v2");
});

it("checks browser origin against the request host when the server URL is internal", async () => {
  vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", companyId);
  const send = (origin: string) => POST(new NextRequest("http://localhost:3101/api/price-sheets/costs/date-batches", {
    method: "POST", body: JSON.stringify(payload()), headers: { host: "127.0.0.1:3101", origin }
  }));
  expect((await send("http://127.0.0.1:3101")).status).toBe(200);
  const writes = mocks.db.mock.calls.length;
  expect((await send("https://evil.test")).status).toBe(403);
  expect((await send("ftp://127.0.0.1:3101")).status).toBe(403);
  expect(mocks.db).toHaveBeenCalledTimes(writes);
});

it("preserves held source lines and applies the independent product", () => {
  const lines = fixture(5, 5);
  lines[0].cost = lines[0].rawCost = 0;
  lines[1].quantity = 0;
  lines[3] = { ...lines[3], productId: lines[2].productId, purchaseDate: lines[2].purchaseDate, cost: lines[2].cost + 1 };
  const plan = purchaseRowHolds(lines, lines.map(line => line.rowNumber), []);
  expect(plan.selected).toEqual([lines[4].rowNumber]);
  expect(plan.notes).toHaveLength(4);
  expect(plan.held).toHaveLength(3);
  const rows = buildPurchaseDateRows(lines, plan.selected, plan.held);
  expect(rows.map(row => [row.priceSelected, row.priceHeld])).toEqual([
    [false, true], [false, true], [false, true], [false, false], [true, false],
  ]);
  const excluded = purchaseRowHolds([lines[4]], [], [6], new Set([lines[4].productId]));
  expect(excluded.notes).toEqual([`6행 ${lines[4].name}: 현재가 후보 겹침`]);
});

it("reports both held prices on one day and respects an explicit choice", () => {
  const lines = fixture(2, 1).map((line, index) => ({ ...line, cost: 300 + index, rawCost: 300 + index }));
  const plan = purchaseRowHolds(lines, [], [2]);
  expect(plan.notes).toEqual(lines.map(line => `${line.rowNumber}행 ${line.name}: 같은 날 적용 단가 미확정`));
  expect(buildPurchaseDateRows(lines, plan.selected, plan.held).map(row => [row.priceSelected, row.priceHeld])).toEqual([[false, true], [false, false]]);
  const choice = purchaseRowHolds(lines, [3], []);
  expect(choice.notes).toEqual([]);
  expect(choice.selected).toEqual([3]);
});

it("자동 최저가와 직접 고른 같은 단가의 선택 출처를 구분한다", () => {
  const lines = fixture(1, 1);
  const original = [...lines[0].raw];
  for (const origin of ["automatic", "customer"] as const) {
    const [row] = buildPurchaseDateRows(lines, [2], [], new Map([[2, origin]]));
    expect(row.rawValues).toEqual([...original, "maju:priceChoice=" + origin]);
    expect(row.priceSelected).toBe(true);
  }
  expect(lines[0].raw).toEqual(original);
});

it("직접 클릭해도 최종 보류한 행은 선택 출처를 붙이지 않고 원본을 그대로 둔다", () => {
  const lines = fixture(1, 1);
  const [row] = buildPurchaseDateRows(lines, [], [2], new Map([[2, "customer"]]));
  expect(row.priceSelected).toBe(false);
  expect(row.priceHeld).toBe(true);
  expect(row.rawValues).toEqual(lines[0].raw);
});

it("200개 원본 열 뒤에만 선택 출처 한 칸을 허용한다", () => {
  const raw = Array.from({ length: 200 }, (_, index) => String(index));
  const [line] = fixture(1, 1);
  const [row] = buildPurchaseDateRows([{ ...line, raw }], [2], [], new Map([[2, "automatic"]]));
  expect(row.rawValues).toEqual([...raw, "maju:priceChoice=automatic"]);
  expect(validPurchaseDateRows([row])).toBe(true);
  expect(validPurchaseDateRows([{ ...row, rawValues: [...raw, "extra"] }])).toBe(false);
});

it("매입 전표 기간 반영은 허용된 회사에서만 노출하고 실행한다", async () => {
  vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", companyId);
  vi.stubEnv("FEATURE_PURCHASE_DOCUMENTS_COMPANY_IDS", "other");
  const body = { companyId, action: "post-documents", from: "2026-12-01", to: "2026-12-01" };
  expect((await post(body)).status).toBe(404);
  expect(mocks.db).not.toHaveBeenCalled();
  vi.stubEnv("FEATURE_PURCHASE_DOCUMENTS_COMPANY_IDS", companyId);
  mocks.db.mockResolvedValueOnce([]);
  expect(await (await GET(new NextRequest(url))).json()).toMatchObject({ purchaseDocumentsEnabled: true });
  mocks.db.mockResolvedValueOnce({ documents_created: 2, lines_posted: 4, inventory_pending_lines: 1 });
  expect(await (await post(body)).json()).toMatchObject({ purchaseDocuments: { documentsCreated: 2, linesPosted: 4, inventoryPendingLines: 1 } });
});
