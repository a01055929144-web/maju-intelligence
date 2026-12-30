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

  it("prefers the master tax type over the file VAT guess", async () => {
    const { withMasterTaxType } = await import("../domains/pricing/purchase-cost-date");
    const lines = [{ productId: "p1", taxType: "exempt" as const }, { productId: "p2", taxType: undefined }, { productId: undefined, taxType: "exempt" as const }];
    expect(withMasterTaxType(lines, new Map([["p1", "taxable" as const], ["p2", "exempt" as const]])).map(line => line.taxType)).toEqual(["taxable", "exempt", "exempt"]);
  });

  it("treats VAT 0 as exempt only when the file has a taxable row", async () => {
    const { parsePurchaseLines } = await import("../domains/pricing/purchase-import");
    const columns = ["거래처명", "날짜", "품목명", "규격", "수량", "단가", "금액", "세액"].map((header, index) => ({ index, letter: "ABCDEFGH"[index], header }));
    const sheetOf = (rows: string[][]) => ({ headerRowNumber: 1, columns, rows: rows.map((cells, i) => ({ rowNumber: i + 2, cells })) });
    const mapping = { supplier: 0, purchaseDate: 1, name: 2, spec: 3, quantity: 4, cost: 5, supplyAmount: 6, vatAmount: 7 };
    const zeroOnly = parsePurchaseLines(sheetOf([["합성", "2026.10.01", "합성 라면", "EA", "1", "1000", "1000", "0"], ["합성", "2026.10.01", "합성 봄동", "KG", "1", "3500", "3500", "0"]]), mapping as never, "auto");
    expect(zeroOnly.lines.map(line => line.taxType)).toEqual([undefined, undefined]);
    const mixed = parsePurchaseLines(sheetOf([["합성", "2026.10.01", "합성 라면", "EA", "1", "1000", "1000", "100"], ["합성", "2026.10.01", "합성 봄동", "KG", "1", "3500", "3500", "0"]]), mapping as never, "auto");
    expect(mixed.lines.map(line => line.taxType)).toEqual(["taxable", "exempt"]);
  });
});
