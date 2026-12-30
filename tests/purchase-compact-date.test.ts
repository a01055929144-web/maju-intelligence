import { expect, it } from "vitest";
import { buildPurchaseSheet, suggestPurchaseMapping, parsePurchaseLines } from "../domains/pricing/purchase-import";

it("날짜 열의 연도 없는 날짜를 보완하고 잘못된 날만 제외해 금액을 정규화한다", () => {
  const sheet = buildPurchaseSheet([["품목명", "구매일", "단가"],
    ...["2026.10.01", "20261001", 46296, "10/1", "20260230"].map(date => ["합성", date, " 1,234.567 원 "])]);
  const { lines } = parsePurchaseLines(sheet, suggestPurchaseMapping(sheet), "excluded");
  expect(lines.map(line => [line.rowNumber, line.purchaseDate, line.cost])).toEqual(
    [2, 3, 4, 5].map(row => [row, "2026-10-01", 1234.57]));
});
