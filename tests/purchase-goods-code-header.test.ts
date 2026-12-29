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

it.each(["입고 단가", "매입 단가(원)", "단가 (원)", "입고단가[원]"])("%s와 품목 코드를 제목 아래에서 찾는다", header => {
  const sheet = buildPurchaseSheet([["합성"], [header, "품목 코드", "품명"], ["450", "00017", "합성"]]);
  expect(suggestPurchaseMapping(sheet)).toMatchObject({ cost: 0, code: 1, name: 2 });
});

it("알 수 없는 가격 열은 추측하지 않고 직접 선택한 열을 사용한다", () => {
  const sheet = buildPurchaseSheet([["코드", "품명", "임의값", "합계"], ["00017", "합성", "150", "900"]]);
  const mapping = suggestPurchaseMapping(sheet);
  expect(mapping.cost).toBeUndefined();
  expect(parsePurchaseLines(sheet, { ...mapping, cost: 2 }, "excluded").lines[0]).toMatchObject({ code: "00017", cost: 150 });
});
