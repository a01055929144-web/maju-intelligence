import { describe, expect, it } from "vitest";
import { validateFixedItemImport } from "../domains/store/fixed-items-import";

const reference = {
  companyName: "합성유통",
  customers: [{ id: "store-1", name: "합성매장" }],
  products: [{ id: "product-1", code: "P-001" }],
};

describe("fixed item Excel import", () => {
  it("groups valid rows by store and keeps file order", () => {
    const result = validateFixedItemImport([{ sourceRowNumber: 2, companyName: "합성유통", customerName: "합성매장", productCode: "P-001", defaultQuantity: "1.250" }], reference);
    expect(result).toEqual({ issues: [], groups: [{ customerId: "store-1", customerName: "합성매장", items: [{ productId: "product-1", defaultQuantity: 1.25 }] }] });
  });

  it.each([
    [{ companyName: "다른회사", customerName: "합성매장", productCode: "P-001", defaultQuantity: "1" }, "회사명이 다릅니다"],
    [{ companyName: "합성유통", customerName: "없는매장", productCode: "P-001", defaultQuantity: "1" }, "매장명을 하나로"],
    [{ companyName: "합성유통", customerName: "합성매장", productCode: "없음", defaultQuantity: "1" }, "상품코드를 하나로"],
    [{ companyName: "합성유통", customerName: "합성매장", productCode: "P-001", defaultQuantity: "0" }, "기본 수량"],
  ])("rejects company, store, product and quantity mismatches", (row, message) => {
    const result = validateFixedItemImport([{ sourceRowNumber: 7, ...row }], reference);
    expect(result.groups).toEqual([]);
    expect(result.issues.some(issue => issue.sourceRowNumber === 7 && issue.message.includes(message))).toBe(true);
  });
});
