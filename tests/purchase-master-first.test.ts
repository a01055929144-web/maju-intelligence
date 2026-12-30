import { afterEach, expect, it, vi } from "vitest";
import { purchaseMasterFirst } from "../lib/pricing/purchase-master-first";
import { partitionMasterRows } from "../application/pricing/import-purchase-file";
import { buildPurchaseSheet, parsePurchaseLines, suggestPurchaseMapping } from "../domains/pricing/purchase-import";
import { aliasKey } from "../domains/pricing/purchase-cost";

afterEach(() => { vi.unstubAllEnvs(); });

it("회사 목록 기본 꺼짐, 정확히 지정된 회사만 사용", () => {
  vi.stubEnv("FEATURE_PURCHASE_MASTER_FIRST_COMPANY_IDS", undefined);
  expect(purchaseMasterFirst("c1")).toBe(false);
  vi.stubEnv("FEATURE_PURCHASE_MASTER_FIRST_COMPANY_IDS", " c10, c2 ");
  expect(purchaseMasterFirst("c1")).toBe(false);
  expect(purchaseMasterFirst("c2")).toBe(true);
  expect(purchaseMasterFirst("")).toBe(false);
});

it("정상 행을 유지하고 마스터 등록 후 같은 원본 행을 다시 연결한다", () => {
  const sheet = buildPurchaseSheet([["품목명", "단가", "단위"], ["합성 배", "100", "개"], ["합성 무", "200", "개"], ["합성 무", "210", "개"]]);
  const { lines } = parsePurchaseLines(sheet, suggestPurchaseMapping(sheet), "auto");
  const item = { id: "a", name: "합성 배", unit: "개", cost: 0, code: "", spec: "" };
  const before = partitionMasterRows(lines, [item]);
  expect(before.matches.get(2)?.id).toBe("a");
  expect(before.held.map(row => row.rowNumber)).toEqual([3, 4]);
  const fresh = [item, { ...item, id: "b", name: "합성 무" }];
  const after = partitionMasterRows(lines, fresh);
  expect(after.held).toEqual([]);
  expect(after.matches.get(3)?.id).toBe("b");
  expect(after.matches.get(4)?.id).toBe("b");
  expect(partitionMasterRows(lines, [...fresh, { ...item, id: "c" }]).held.map(row => row.rowNumber)).toEqual([2]);
});

it("마스터 원문 키를 유지하고 매입처 연결이 필요한 행만 보류한다", () => {
  const sheet = buildPurchaseSheet([["상품명", "단가", "매입처"], ["합성 파", "110", ""], ["합성 파", "200", "합성 공급사"]]);
  const { lines } = parsePurchaseLines(sheet, suggestPurchaseMapping(sheet), "auto");
  const master = { id: "a", name: "관리 품목", unit: "", cost: 0, code: "", spec: "", sourceOnly: true,
    supplierRawKey: aliasKey("합성 파", "", "") };
  expect(partitionMasterRows(lines, [master]).held.map(row => row.rowNumber)).toEqual([3]);
});

it("회사 설정이 켜진 경우에만 미연결 원본 행과 사유를 돌려주고 정상 매입만 저장한다", async () => {
  const { importPurchaseFile } = await import("../application/pricing/import-purchase-file");
  const companyId = "10000000-0000-4000-8000-000000000001";
  const product = { id: "20000000-0000-4000-8000-000000000002", name: "합성 배", unit: "개", cost: 0, code: "", spec: "" };
  const repo = { load: async () => ({ products: [product], excludedCodes: [] }), saveHistory: vi.fn(async () => {}) };
  const input = { companyId, kind: "purchase" as const, receiptDate: "2026-12-30", today: "2026-12-30",
    fileName: "합성.xlsx", actor: "합성", matrix: [["품목명", "단가", "수량", "단위"], ["합성 배", 120, 1, "개"], ["합성 무", 150, 1, "개"]] };
  expect(await importPurchaseFile(repo, input)).not.toHaveProperty("masterHolds");
  const result = await importPurchaseFile(repo, { ...input, masterFirst: true });
  expect(result.masterHolds).toEqual([{ rowNumber: 3, reason: "마스터 등록 필요" }]);
  expect(result.receiptCount).toBe(1);
  expect(result.candidates.map(item => item.productId)).toEqual([product.id]);
  repo.saveHistory.mockClear();
  const held = await importPurchaseFile(repo, { ...input, masterFirst: true, matrix: [input.matrix[0], input.matrix[2]] });
  expect(held.masterHolds).toEqual([{ rowNumber: 2, reason: "마스터 등록 필요" }]);
  expect(repo.saveHistory).not.toHaveBeenCalled();
});
