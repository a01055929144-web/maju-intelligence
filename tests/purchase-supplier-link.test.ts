import { describe, expect, it } from "vitest";
import { aliasKey, matchCostImportRow, supplierLinkTargets, unlinkedSourceTargets, type CostProduct } from "../domains/pricing/purchase-cost";

const base = (id: string, name: string, spec: string, extra: Partial<CostProduct> = {}): CostProduct =>
  ({ id, code: "", name, spec, unit: "EA", cost: 1000, ...extra }) as CostProduct;

describe("supplierLinkTargets", () => {
  const products = [
    base("p1", "콘센트치킨스타", "1.2KG*6EA", { supplierName: "기본 매입처", supplierProductId: "s1" }),
    base("p2", "양파", "1KG", { supplierName: "새매입처", supplierProductId: "s2" }),
  ];
  const line = (rawName: string, name: string, spec: string, supplier: string) => ({ rawName, name, spec, unit: "", code: "", supplier, cost: 9818 });

  it("links an existing product to a supplier that is not linked yet, once per raw line", () => {
    const targets = supplierLinkTargets([
      line("콘센트치킨스타 [1.2KG*6EA]", "콘센트치킨스타", "1.2KG*6EA", "(주)가짜푸드"),
      line("콘센트치킨스타 [1.2KG*6EA]", "콘센트치킨스타", "1.2KG*6EA", "(주)가짜푸드"),
    ], products);
    expect(targets).toEqual([{ productId: "p1", rawName: "콘센트치킨스타 [1.2KG*6EA]", spec: "1.2KG*6EA", unit: "", cost: 9818, supplierName: "(주)가짜푸드" }]);
  });

  it("skips lines already linked to that supplier, lines without supplier, and lines with no existing product", () => {
    expect(supplierLinkTargets([
      line("양파 [1KG]", "양파", "1KG", "새매입처"),
      line("콘센트치킨스타", "콘센트치킨스타", "1.2KG*6EA", ""),
      line("처음보는품목", "처음보는품목", "", "(주)가짜푸드"),
    ], products)).toEqual([]);
  });

  it("uses the same source text confirmed under another supplier when only the unit tells products apart", () => {
    const radish = [
      base("ea", "무", "", { unit: "EA", supplierName: "기본 매입처", supplierProductId: "s-ea", supplierRawKey: aliasKey("무 [ea]", "", "ea") }),
      base("kg", "무", "", { unit: "KG", supplierName: "기본 매입처", supplierProductId: "s-kg", supplierRawKey: aliasKey("무 [kg]", "", "kg") }),
    ];
    const row = (unit: string) => ({ ...line(`무 [${unit}]`, "무", "", "(유)합성농산"), unit });
    expect(supplierLinkTargets([row("ea"), row("kg")], radish).map((target) => target.productId)).toEqual(["ea", "kg"]);
  });
});

describe("purchase files without product codes", () => {
  const nuts = (id: string, unit = "EA") => base(id, "합성 견과 [1KG*10EA]", "1KG*10EA", { unit: "", supplierName: "합성농산", supplierProductId: `s-${id}`, supplierRawKey: aliasKey("합성 견과 [1KG*10EA]", "1KG*10EA", unit) });
  const row = { code: "", name: "합성 견과", spec: "1KG*10EA", unit: "", supplier: "합성농산", cost: 100 };
  it("finds the linked product when the source name already contains the spec", () => {
    expect(matchCostImportRow(row, [nuts("p1")])?.id).toBe("p1");
    expect(matchCostImportRow(row, [nuts("p1", "EA"), nuts("p2", "BOX")])).toBeNull();
  });
});

describe("unlinkedSourceTargets", () => {
  const row = (extra: object) => ({ rawName: "무 [ea]", name: "무", spec: "", unit: "ea", code: "", supplier: "합성농산", cost: 900, productId: "p1", ...extra });

  it("keeps hand-picked products once and skips rows that are already linked or have no supplier", () => {
    expect(unlinkedSourceTargets([row({}), row({ cost: 950 }), row({ rawName: "배", supplierProductId: "s1" }), row({ rawName: "귤", supplier: "" }), row({ rawName: "감", productId: undefined })]))
      .toEqual([{ productId: "p1", rawName: "무 [ea]", spec: "", unit: "ea", cost: 900, supplierName: "합성농산" }]);
  });

  it("does not guess when one source text points at two products", () => {
    expect(unlinkedSourceTargets([row({}), row({ productId: "p2" }), row({})])).toEqual([]);
  });
});
