import { describe, expect, it } from "vitest";
import { effectivePurchaseUnit, holdUnitMismatchedPrices, type PurchaseDateRow } from "../domains/pricing/purchase-cost-date";

// 합성 데이터: 단위 열 없이 규격에 단위가 들어 있는 ERP 매입 파일 모양.

describe("ERP 규격의 단위", () => {
  it("reads the unit from a spec that starts with a unit", () => {
    expect(effectivePurchaseUnit("", "KG")).toBe("KG");
    expect(effectivePurchaseUnit("", "BOX")).toBe("BOX");
    expect(effectivePurchaseUnit("", "EA(2KG)")).toBe("");
    expect(effectivePurchaseUnit("", "BOX(4KG)")).toBe("");
    expect(effectivePurchaseUnit("", "켤레")).toBe("");
    expect(effectivePurchaseUnit("", "마리")).toBe("마리");
    expect(effectivePurchaseUnit("", "축(10마리)")).toBe("");
    expect(effectivePurchaseUnit("", "1.8L")).toBe("");
    expect(effectivePurchaseUnit("봉", "KG")).toBe("봉");
  });

  it("does not hold the current price when the spec unit matches the sales unit", () => {
    const row = { productId: "p1", priceDate: "2026-10-01", cost: 3500, selectedSourceRowNumber: 2, priceSelected: true, priceHeld: false, productName: "합성 봄동", spec: "KG", unit: "", supplierName: "합성", erpCode: "" } as unknown as PurchaseDateRow;
    expect(holdUnitMismatchedPrices([row], new Map([["p1", "KG"]]))[0]).toMatchObject({ priceSelected: true, priceHeld: false });
    expect(holdUnitMismatchedPrices([{ ...row, spec: "BOX" }], new Map([["p1", "KG"]]))[0]).toMatchObject({ priceSelected: false, priceHeld: true });
  });
});
