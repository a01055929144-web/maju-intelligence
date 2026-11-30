import { expect, it, vi } from "vitest";
import { importPurchaseFile, preparePurchaseImport, type PurchaseFileRepository } from "../application/pricing/import-purchase-file";
import { buildPurchaseSheet, purchaseLineKey, suggestPurchaseMapping } from "../domains/pricing/purchase-import";
import { aliasKey } from "../domains/pricing/purchase-cost";
import type { PurchaseDateRow } from "../domains/pricing/purchase-cost-date";

const companyId = "00000000-0000-4000-8000-000000000001";
const runId = "30000000-0000-4000-8000-000000000001";
const productId = "20000000-0000-4000-8000-000000000001";
const supplierProductId = "40000000-0000-4000-8000-000000000001";
const headers = ["일자-No.", "거래처명", "품목명(규격)", "수량", "단가", "공급가액", "부가세", "합계"];
// Synthetic eight-column ERP fixture only. No real workbook, supplier or price is copied.
const fixture = () => [headers,
  ["2026/11/28 -1", "합성 매입처", "합성 양파 [봉]", 0.7, 100, 70, 0, 70],
  ["2026/11/29 -2", "합성 매입처", "합성 양파 [봉]", 2, 110, 220, 0, 220],
  ["2026/11/29 -3", "합성 매입처", "합계", 2.7, 210, 290, 0, 290],
];
const input = () => ({ companyId, runId, kind: "purchase" as const, matrix: fixture(), receiptDate: "2026-11-29", today: "2026-11-30", fileName: "합성 구매.xlsx", actor: "합성 담당" });
function repository() {
  const saved: Array<{ rows: PurchaseDateRow[]; batchId: string; companyId: string }> = [];
  const load = vi.fn(async () => ({ products: [{ id: productId, code: "", name: "이름을 고친 합성 양파", spec: "", unit: "봉", cost: 90,
    priceDate: "2026-11-27", supplierName: "합성 매입처", supplierProductId, supplierRawCost: 90,
    supplierRawKey: aliasKey("합성 양파 [봉]", "", "봉") }], excludedCodes: [] }));
  const saveHistory = vi.fn<PurchaseFileRepository["saveHistory"]>(async value => {
    saved.push(value);
    return { batchId: value.batchId, status: "completed", rowCount: value.rows.length, recalcRunId: null,
      historyOnlyProductCount: new Set(value.rows.map(row => row.productId)).size };
  });
  return { load, saveHistory, saved };
}

it("reuses eight mappings, keeps two dates/original quantity and returns latest pending price without selecting a price write", async () => {
  const repo = repository();
  const result = await importPurchaseFile(repo, input());
  expect(Object.keys(suggestPurchaseMapping(buildPurchaseSheet(fixture())))).toHaveLength(8);
  expect(result.receiptCount).toBe(2);
  expect(result.skippedCount).toBe(1);
  expect(result.candidates).toEqual([{ productId, supplierProductId, expectedCost: 90, expectedSupplierCost: 90,
    cost: 110, priceDate: "2026-11-29", sourceRows: [3], reviewReason: "" }]);
  expect(repo.saved[0].rows.map(row => [row.priceDate, row.quantity, row.cost, row.unitPrice, row.priceSelected, row.priceHeld])).toEqual([
    ["2026-11-28", 0.7, 100, 100, false, true], ["2026-11-29", 2, 110, 110, false, true],
  ]);
  expect(repo.saved[0].rows[0].lineKey).toBe(purchaseLineKey("합성 양파", "봉"));
  await importPurchaseFile(repo, input());
  expect(repo.saved[1]).toEqual(repo.saved[0]); // Retry uses the same run UUID and receipt payload.
});

it("rejects sales, invalid dates and company/run IDs before any repository work", async () => {
  const repo = repository();
  await expect(importPurchaseFile(repo, { ...input(), kind: "sales" })).rejects.toThrow("판매 파일");
  await expect(importPurchaseFile(repo, { ...input(), companyId: "other" })).rejects.toThrow("회사");
  await expect(importPurchaseFile(repo, { ...input(), runId: "new-id" })).rejects.toThrow("실행");
  expect(repo.load).not.toHaveBeenCalled();
  await expect(importPurchaseFile(repo, { ...input(), matrix: [headers, ["잘못된 날짜", "합성 매입처", "합성 양파 [봉]", 1, 100]] })).rejects.toThrow("구매일");
  expect(repo.saveHistory).not.toHaveBeenCalled();
});

it("leaves unmatched and return rows for review without creating a product or saving a price", async () => {
  const repo = repository();
  const result = await importPurchaseFile(repo, { ...input(), matrix: [headers,
    ["2026/11/29 -1", "다른 합성 매입처", "모르는 품목 [봉]", 1, 100],
    ["2026/11/29 -2", "합성 매입처", "합성 양파 [봉]", -1, 100],
  ] });
  expect(result).toMatchObject({ receiptCount: 0, batchId: null, candidates: [], reviewRows: [2], returnRows: [3] });
  expect(repo.saveHistory).not.toHaveBeenCalled();
});

it("does not choose conflicting latest prices or a mismatched/future unit price for automatic application", async () => {
  const repo = repository();
  const conflict = await importPurchaseFile(repo, { ...input(), matrix: [headers,
    ["2026/11/29 -1", "합성 매입처", "합성 양파 [봉]", 1, 100],
    ["2026/11/29 -2", "합성 매입처", "합성 양파 [봉]", 1, 120],
  ] });
  expect(conflict.candidates[0].reviewReason).toContain("상이 단가");
  expect(repo.saved[0].rows.filter(row => row.priceHeld)).toHaveLength(1);
  expect(repo.saved[0].rows.every(row => !row.priceSelected)).toBe(true);
  const future = await importPurchaseFile(repo, { ...input(), today: "2026-11-28" });
  expect(future.candidates[0].reviewReason).toContain("미래");
});

it("preserves manual preview errors, mapping edits and explicit row exclusions", () => {
  const sheet = buildPurchaseSheet(fixture());
  const preview = preparePurchaseImport({ sheet, vatMode: "auto", receiptDate: "2026-11-29", products: [], skipRows: new Set([3, 4]) });
  expect(preview.lines.map(line => line.rowNumber)).toEqual([2]);
  expect(preview.all).toHaveLength(3);
  expect(() => preparePurchaseImport({ sheet, mapping: {}, vatMode: "auto", receiptDate: "2026-11-29", products: [] })).toThrow("필수 열");
  expect(preparePurchaseImport({ sheet, vatMode: "auto", receiptDate: "2026-11-29", products: [], skipRows: new Set([2, 3, 4]) }).error).toContain("모든 줄이 제외");
});
