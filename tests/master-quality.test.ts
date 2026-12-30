import { expect, it } from "vitest";
import { masterQualityIssues } from "../domains/product/master-quality";

const base = { id: "1", productCode: "001", taxType: "exempt", purchaseUnit: "EA", salesUnit: "개", category: "채소" };

it("검색 전 양쪽 중복과 여러 누락을 표시하고 수정하면 해제한다", () => {
  const other = { ...base, id: "2", productCode: " 001 ", taxType: "", missingPurchaseUnit: true, salesUnit: " ", category: "미분류" };
  const issues = masterQualityIssues([base, other]);
  expect(issues.get("1")).toEqual(["코드 중복"]);
  expect(issues.get("2")).toEqual(["코드 중복", "과세 미입력", "매입 단위 미입력", "판매 단위 미입력", "구분 없음"]);
  expect(masterQualityIssues([base, { ...base, id: "2", productCode: "002" }]).size).toBe(0);
});

it("빈 코드끼리는 중복으로 세지 않고 누락 상품은 한 번만 센다", () => {
  const issues = masterQualityIssues([{ ...base, productCode: "" }, { ...base, id: "2", productCode: " ", purchaseUnit: "", category: "" }]);
  expect(Array.from(issues.entries())).toEqual([["2", ["매입 단위 미입력", "구분 없음"]]]);
});
