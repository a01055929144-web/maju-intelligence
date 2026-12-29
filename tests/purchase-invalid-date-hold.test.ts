import { expect, it } from "vitest";
import { preparePurchaseImport } from "../application/pricing/import-purchase-file";
import { buildPurchaseSheet } from "../domains/pricing/purchase-import";

const preview = (matrix: string[][]) => preparePurchaseImport({
  sheet: buildPurchaseSheet(matrix), products: [], vatMode: "excluded", receiptDate: "2026-12-29"
});

it("구매일 오류를 정상 거래와 분리하고 임의 적용일로 대체하지 않는다", () => {
  const result = preview([
    ["합성 매입"],
    ["품목명", "단가", "날짜"],
    ["합성 가", "125.125", "2026.10.01"],
    ["합성 나", "300", "2026.11.31"],
    ["합성 다", "500", ""],
    ["합성 라", "450", "2026.12.01"]
  ]);
  expect(result.error).toBe("");
  expect(result.dateHolds).toEqual([{ rowNumber: 4, name: "합성 나" }, { rowNumber: 5, name: "합성 다" }]);
  expect(result.lines.map(line => [line.rowNumber, line.purchaseDate])).toEqual([[3, "2026-10-01"], [6, "2026-12-01"]]);
  expect(result.all.map(line => line.rowNumber)).toEqual([3, 6]);
});

it("구매일을 모두 보류하면 저장할 행과 오류 이유를 구분한다", () => {
  const result = preview([["품목명", "단가", "날짜"], ["합성 나", "300", "2026.02.30"]]);
  expect(result.error).toContain("구매일");
  expect(result.lines).toHaveLength(0);
  expect(result.dateHolds).toEqual([{ rowNumber: 2, name: "합성 나" }]);
});

it("날짜 열을 쓰지 않는 양식은 지정한 적용일을 따른다", () => {
  const result = preview([["품목명", "단가"], ["합성 가", "250"]]);
  expect(result.lines[0].purchaseDate).toBe("2026-12-29");
  expect(result.dateHolds).toEqual([]);
});
