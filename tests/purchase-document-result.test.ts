import { expect, it } from "vitest";
import { documentCounts, validDocumentRange } from "../components/purchase-import/purchase-document-result";
import { mergePurchaseDocumentResults } from "../lib/pricing/purchase-documents";

it("여러 묶음의 재고 대기 줄을 제외하고 실패 구간과 확인 사유를 보존한다", () => {
  const date = { from: "2026-12-03", to: "2026-12-03" };
  const summary = mergePurchaseDocumentResults([], [date]);
  summary.documentsCreated = 2;
  summary.linesPosted = 7;
  summary.inventoryPendingLines = 2;
  summary.skipped = { unmapped_supplier: 1, tax_unknown: 2, no_match: 3, locked: 4, zero_amount: 5 };
  const counts = documentCounts([{ summary }, { summary }, { ...date, summary: { error: true } }]);
  expect(counts).toMatchObject({ created: 4, posted: 10, pending: 4,
    skipped: { unmapped_supplier: 2, tax_unknown: 4, no_match: 6, locked: 8, zero_amount: 10 },
    failed: [date, date, date] });
  expect(documentCounts([date]).confirmedBatches).toBe(0);
});

it("시작일을 포함해 최대 31일만 다시 반영한다", () => {
  expect(validDocumentRange("2026-12-01", "2026-12-31")).toBe(true);
  expect(validDocumentRange("2026-12-01", "2027-01-01")).toBe(false);
  expect(validDocumentRange("2026-12-02", "2026-12-01")).toBe(false);
  expect(validDocumentRange("2026-02-30", "2026-03-01")).toBe(false);
  expect(validDocumentRange("", "")).toBe(false);
});
