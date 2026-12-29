import { expect, it } from "vitest";
import { buildPurchaseSheet, parsePurchaseLines, suggestPurchaseMapping } from "../domains/pricing/purchase-import";

it.each(["물품코드", "물품 코드", "품목코드", "ERP 코드"])("%s 열에서 앞자리 0과 원본 행을 유지한다", header => {
  const sheet = buildPurchaseSheet([
    ["합성 월별 매입"],
    ["거래처명", "날짜", header, "품목명", "규격", "수량", "단가", "금액", "세액", "구분"],
    ["합성 공급사", "2026.10.01", "00017", "합성 품목", "BOX", 2, "414.285", 829, 83, "매입"]
  ]);
  const mapping = suggestPurchaseMapping(sheet);
  expect(mapping).toMatchObject({ supplier: 0, purchaseDate: 1, code: 2, name: 3, quantity: 5, cost: 6, vatAmount: 8 });
  const { lines } = parsePurchaseLines(sheet, mapping, "excluded");
  expect(lines).toMatchObject([{ rowNumber: 3, code: "00017", purchaseDate: "2026-10-01", quantity: 2, cost: 414.29 }]);
});
