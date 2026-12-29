import { expect, it } from "vitest";
import { buildPurchaseSheet, parsePurchaseLines, suggestPurchaseMapping } from "../domains/pricing/purchase-import";
import { buildPurchaseDateRows, validPurchaseDateRows } from "../domains/pricing/purchase-cost-date";
import { conflictingPurchaseRows, linkedPriceChoice } from "../domains/pricing/purchase-linked-holds";

it("연결 후 같은 품목·날짜로 합쳐진 서로 다른 가격만 이력에 남긴다", () => {
  const sheet = buildPurchaseSheet([
    ["코드", "품목명", "구매일", "단가"],
    ["A", "합성가", "2026.10.01", 120],
    ["B", "합성나", "2026.10.01", 135],
    ["C", "합성다", "2026.10.01", 170],
    ["A", "합성가", "2026.09.30", 105]
  ]);
  const { lines } = parsePurchaseLines(sheet, suggestPurchaseMapping(sheet), "excluded");
  const mapped = lines.map(line => ({
    ...line,
    productId: line.code === "C" ? "20000000-0000-4000-8000-000000000002" : "20000000-0000-4000-8000-000000000001"
  }));
  const pair = mapped.slice(0, 2);
  expect(linkedPriceChoice(pair)?.rowNumber).toBe(2);
  expect(linkedPriceChoice(pair, "3")?.rowNumber).toBe(3);
  expect(linkedPriceChoice(pair, "hold")).toBeUndefined();
  const selected = buildPurchaseDateRows(mapped, [3, 4, 5], []);
  expect(selected.map(row => [row.unitPrice, row.priceSelected, row.priceHeld])).toEqual([
    [120, false, false], [135, true, false], [170, true, false], [105, true, false],
  ]);
  const holds = conflictingPurchaseRows(mapped, line => line.code === "C" ? "other" : "same", "2026-10-01");
  expect(holds.map(row => row.rowNumber)).toEqual([2, 3]);
  const held = holds.map(row => row.rowNumber);
  const rows = buildPurchaseDateRows(mapped, mapped.map(row => row.rowNumber).filter(n => !held.includes(n)), held);
  expect(validPurchaseDateRows(rows)).toBe(true);
  expect(rows.map(row => row.priceSelected)).toEqual([false, false, true, true]);
  expect(rows.filter(row => row.priceHeld)).toHaveLength(1);
  expect(rows.map(row => row.unitPrice)).toEqual([120, 135, 170, 105]);
  expect(conflictingPurchaseRows(lines, line => line.code, "2026-10-01")).toEqual([]);
});
