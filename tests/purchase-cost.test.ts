import { describe, expect, it } from "vitest";
import { findDuplicateSuspects, matchCostImportRow, mergePurchaseLinesForCatalog, parseCostImportRows, type CostProduct } from "../domains/pricing/purchase-cost";
import { updatePurchaseCosts } from "../application/pricing/update-purchase-cost";

const products: CostProduct[] = [
  { id: "a", code: "P-1", name: "양파", spec: "10kg", unit: "박스", cost: 10000, supplierCode: "ERP-1", supplierName: "유통사 A", supplierProductId: "supplier-a" },
  { id: "b", code: "P-2", name: "양파", spec: "5kg", unit: "박스", cost: 5000, supplierCode: "ERP-2", supplierName: "유통사 A" },
];

describe("purchase cost import", () => {
  it("rebuilds same-product date conflicts after suppliers are linked", () => {
    const linked = [
      { ...products[0], supplierName: "유통사 A", supplierProductId: "supplier-a", supplierRawKey: "계란특란||판" },
      { ...products[0], supplierName: "유통사 B", supplierProductId: "supplier-b", supplierRawKey: "계란특란||판" },
    ];
    const line = (rowNumber: number, supplier: string, cost: number) => ({ code: "", cost, lineKey: "계란특란||판", name: "계란(특란)", purchaseDate: "2026-11-19", quantity: 1, rawName: "계란(특란)", rowNumber, spec: "", supplier, unit: "판" });
    const result = mergePurchaseLinesForCatalog([line(2, "유통사 A", 6000), line(3, "유통사 B", 5800)], linked);
    expect(result.merged).toHaveLength(0);
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0].candidates.map(item => item.cost)).toEqual([6000, 5800]);
  });
  it("keeps same-supplier same-date prices as a current-price choice", () => {
    const linked = [{ ...products[0], name: "딜", spec: "", unit: "kg", supplierName: "(유)로즈마리향기", supplierProductId: "supplier-a" }];
    const line = (rowNumber: number, cost: number) => ({ code: "", cost, lineKey: "딜|kg", name: "딜", purchaseDate: "2026-11-20", quantity: 1, rawName: "딜 [kg]", rowNumber, spec: "", supplier: "(유)로즈마리향기", unit: "kg" });
    const result = mergePurchaseLinesForCatalog([line(266, 600), line(273, 50000)], linked);
    expect(result.merged).toHaveLength(0);
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0].supplier).toBe("(유)로즈마리향기");
    expect(result.conflicts[0].candidates.map(item => item.cost)).toEqual([600, 50000]);
  });
  it("matches ERP code first, then exact name and spec", () => {
    expect(matchCostImportRow({ code: "ERP-1", name: "다른 이름", spec: "", unit: "", supplier: "유통사 A", cost: 9000 }, products)?.id).toBe("a");
    expect(matchCostImportRow({ code: "", name: "양파", spec: "5kg", unit: "", supplier: "유통사 A", cost: 4000 }, products)?.id).toBe("b");
    expect(matchCostImportRow({ code: "", name: "양파", spec: "20kg", unit: "", supplier: "유통사 A", cost: 4000 }, products)).toBeNull();
    expect(matchCostImportRow({ code: "", name: "양파", spec: "10kg", unit: "", supplier: "", cost: 9000 }, [...products, { ...products[0], supplierName: "유통사 B", supplierProductId: "supplier-b" }])?.supplierProductId).toBeUndefined();
  });

  it("keeps capacity and grade variants separate and pending review", () => {
    const variants: CostProduct[] = [
      { id: "1.8l", code: "", name: "미림", spec: "1.8L", unit: "병", cost: 3000 },
      { id: "18l", code: "", name: "미림 18L", spec: "", unit: "통", cost: 20000 },
      { id: "500ml", code: "", name: "미림", spec: "500ml", unit: "병", cost: 1200 },
      { id: "normal", code: "", name: "사과 정상", spec: "10kg", unit: "박스", cost: 30000 },
      { id: "b", code: "", name: "사과 B급", spec: "10kg", unit: "박스", cost: 18000 }
    ];
    const row = (name: string, spec = "", unit = "") => ({ code: "", name, spec, unit, supplier: "", cost: 1 });

    expect(matchCostImportRow(row("미림 1.8L", "", "병"), variants)?.id).toBe("1.8l");
    expect(matchCostImportRow(row("미림 18L", "", "병"), variants)?.id).toBe("18l");
    expect(matchCostImportRow(row("미림 500ml", "", "병"), variants)?.id).toBe("500ml");
    expect(matchCostImportRow(row("미림 5L", "", "병"), variants)).toBeNull();
    expect(matchCostImportRow(row("사과 정상", "10kg", "박스"), variants)?.id).toBe("normal");
    expect(matchCostImportRow(row("사과 B급", "10kg", "박스"), variants)?.id).toBe("b");
    expect(findDuplicateSuspects(row("미림 5L", "", "병"), variants)[0]?.reason).toContain("규격이 다른 상품");
  });

  it("rejects an empty cost rather than treating it as zero", () => {
    expect(() => parseCostImportRows([{ 품목: "양파", 매입가: "" }], { code: "", name: "품목", spec: "", unit: "", supplier: "", cost: "매입가" })).toThrow("2행");
  });

  it("reports how many rows were saved before a later failure", async () => {
    let calls = 0;
    const action = updatePurchaseCosts({ list: async () => ({}), save: async () => { calls++; if (calls === 2) throw new Error("충돌"); } });
    await expect(action.save("company", "owner", [
      { productId: "a", expectedCost: 1, cost: 0.29 },
      { productId: "b", expectedCost: 2, cost: 3 },
    ])).rejects.toThrow("1개 저장됨 · 1개 미저장");
  });
});

describe("ERP-50 매입 중복 후보 표시 순서", () => {
  const line = { name: "합성양배추", code: "S-7", supplier: "합성 별칭", unit: "봉", spec: "", cost: 10 };
  const exact = { ...products[0], name: line.name, supplierName: "합성 본사", supplierCode: "X" };
  const similar = { ...products[1], name: "합성양배추농장", supplierName: "합성 본사", supplierCode: "s-7" };

  it("두 번째 연결의 별칭도 제한 전에 대조하며 자동 연결하지 않는다", () => {
    const catalog = [exact, { ...similar, supplierCode: "X" }, { ...similar, supplierAliases: ["㈜합성별칭"] }];
    expect(findDuplicateSuspects(line, catalog, 1)[0]).toMatchObject({ productId: "b", reason: expect.stringContaining("코드 일치") });
    expect(findDuplicateSuspects(line, catalog).map(item => item.productId)).toEqual(["b", "a"]);
    expect(matchCostImportRow(line, catalog)).toBeNull();
  });

  it("다른 매입처 코드, 공백 코드, 숨김과 이름이 무관한 상품은 우선하지 않는다", () => {
    expect(findDuplicateSuspects(line, [exact, similar])[0].productId).toBe("a");
    expect(findDuplicateSuspects({ ...line, code: " " }, [exact, { ...similar, code: "" }])[0].productId).toBe("a");
    expect(findDuplicateSuspects(line, [exact, { ...similar, code: "S-7", hidden: true },
      { ...similar, id: "c", code: "S-7", name: "모의생수" }]).map(item => item.productId)).toEqual(["a"]);
  });

  it("같은 상품 코드 후보끼리는 이름 유사도 순이며 동점은 자동 연결하지 않는다", () => {
    const catalog = [{ ...similar, code: line.code }, { ...exact, code: line.code }];
    expect(findDuplicateSuspects(line, catalog).map(item => item.productId)).toEqual(["a", "b"]);
    expect(matchCostImportRow({ ...line, supplier: "" }, catalog)).toBeNull();
  });
});
