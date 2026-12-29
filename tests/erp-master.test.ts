import { describe, expect, it } from "vitest";
import { matchByAlias, matchCostImportRow, aliasKey, supplierLinkTargets, type CostProduct } from "../domains/pricing/purchase-cost";
import { parseErpMaster, planErpMaster, type ErpMasterProduct } from "../domains/product/erp-master";

const sheet = (...rows: string[][]) => parseErpMaster([["회사명 : 합성회사"], ["품목코드", "품목명", "품목구분", "규격정보", "구매처명"], ...rows, ["2026/12/15 오후 6:02:01"]]);
const row = (code: string, name: string, spec = "", supplier = "") => [code, name, "[상품]", spec, supplier];
const product = (id: string, name: string, extra: Partial<ErpMasterProduct> = {}): ErpMasterProduct => ({ id, code: `P-00000${id}`, name, unit: "EA", hidden: false, sources: [], ...extra });

describe("ERP 품목등록 파일", () => {
  it("keeps leading zeros and skips the title and printed-at lines", () => {
    expect(sheet(row("000002", "무", "ea", "합성농산"))).toEqual([{ code: "000002", sourceName: "무 [ea]", name: "무", spec: "", unit: "ea", supplier: "합성농산" }]);
  });
  it("rejects a file without codes and a file that repeats a code", () => {
    expect(() => parseErpMaster([["품목명"], ["무"]])).toThrow("품목코드와 품목명");
    expect(() => sheet(row("1", "무"), row("1", "배"))).toThrow("두 번 이상");
  });
});

describe("planErpMaster", () => {
  it("matches the saved source text, including the unit, and hides what only the master has", () => {
    const plan = planErpMaster(sheet(row("01", "무", "ea", "합성농산"), row("02", "무", "kg"), row("03", "귤", "box")), [
      product("1", "무", { sources: [{ name: "무 [ea]", spec: "", supplier: "다른농산" }] }),
      product("2", "무", { sources: [{ name: "무 [kg]", spec: "", supplier: "" }] }),
    ]);
    expect(plan.matched.map((item) => [item.productId, item.row.code, item.supplierDiffers])).toEqual([["1", "01", true], ["2", "02", false]]);
    expect(plan.create.map((item) => item.code)).toEqual(["03"]);
    expect(plan.review).toEqual([]);
  });

  it("never guesses: name-only, shared and missing matches wait, and their codes are not created", () => {
    const rows = sheet(row("01", "고수", "kg"), row("02", "간장", "13L"), row("03", "간장", "13L"));
    const products = [product("1", "고수 [단]"), product("2", "간장 [13L]"), product("3", "없는 상품")];
    const plan = planErpMaster(rows, products);
    expect(plan.matched).toEqual([]);
    expect(plan.create).toEqual([]);
    expect(plan.review.map((item) => [item.productId, item.candidates.length])).toEqual([["1", 1], ["2", 2], ["3", 0]]);
    const picked = planErpMaster(rows, products, { "1": "01", "2": "03" });
    expect(picked.matched.map((item) => item.row.code)).toEqual(["01", "03"]);
    expect(picked.create.map((item) => item.code)).toEqual(["02"]);
    expect(() => planErpMaster(rows, products, { "1": "01", "2": "01" })).toThrow("쓸 수 없습니다");
    expect(() => planErpMaster(rows, products, { "1": "99" })).toThrow("쓸 수 없습니다");
  });

  it("does not give one code to two products", () => {
    const plan = planErpMaster(sheet(row("01", "치즈", "1KG")), [product("1", "치즈 [1KG]"), product("2", "치즈 [1KG]")]);
    expect(plan.matched).toEqual([]);
    expect(plan.review).toHaveLength(2);
    expect(plan.create).toEqual([]);
  });

  it("prefers the product on sale over a hidden duplicate", () => {
    const plan = planErpMaster(sheet(row("01", "치즈", "1KG"), row("02", "운임비")), [product("1", "치즈 [1KG]", { hidden: true }), product("2", "치즈 [1KG]"), product("3", "운임비", { hidden: true })]);
    expect(plan.matched.map((item) => [item.productId, item.row.code])).toEqual([["2", "01"], ["3", "02"]]);
  });

  it("changes nothing when the same file is uploaded again", () => {
    const rows = sheet(row("01", "무", "ea", "(주)합성농산"));
    const plan = planErpMaster(rows, [product("1", "이름을 고친 무", { code: "01", defaultSupplier: "합성농산" })]);
    expect(plan.matched).toMatchObject([{ productId: "1", changed: false }]);
    expect(plan.create).toEqual([]);
  });
});

describe("purchase upload finds hidden master products", () => {
  const hidden: CostProduct = { id: "m1", code: "01500", name: "귤", spec: "", unit: "BOX", cost: 0, hidden: true, sourceOnly: true, supplierRawKey: aliasKey("귤 [box]", "", "box") };
  const line = (unit: string, code = "") => ({ rawName: `귤 [${unit}]`, name: "귤", spec: "", unit, code, supplier: "합성농산", cost: 9000 });
  it("links by identical source text or ERP code, never by name alone", () => {
    expect(matchByAlias(aliasKey("귤 [box]", "", "box"), "합성농산", [hidden])?.id).toBe("m1");
    expect(supplierLinkTargets([line("box")], [hidden]).map((target) => target.productId)).toEqual(["m1"]);
    expect(matchCostImportRow(line("kg"), [hidden])).toBeNull();
    expect(matchCostImportRow(line("kg", "01500"), [hidden])?.id).toBe("m1");
  });
});

describe("물품코드·물품명 머리글 (12/29 중앙식자재 ERP)", () => {
  it("물품코드·물품명·규격 열을 읽고 앞자리 0을 지킨다", () => {
    const rows = parseErpMaster([["물품코드", "물품명", "규격", "과세구분", "메모", "바코드"], ["0001", "합성랩/50CM", "EA", "과세", "", "창고"], ["0003", "합성소스", "EA(283G)", "과세", "", ""]]);
    expect(rows.map((row) => row.code)).toEqual(["0001", "0003"]);
    expect(rows[1].sourceName).toBe("합성소스 [EA(283G)]");
    expect(rows[0].supplier).toBe("");
  });
});

describe("상품 마스터 과세", () => {
  it.each([
    ["과세구분", "과세", "taxable"], ["과세구분(과세/면세)", "면세", "exempt"],
    ["과세여부", "Y", "taxable"], ["과세 여부", "N", "exempt"],
    ["면세여부", "예", "exempt"], ["면세여부", "아니오", "taxable"],
  ])("%s %s 값을 해석한다", (header, cell, expected) => {
    const [item] = parseErpMaster([["물품코드", "물품명", header], ["SYN", "합성", cell]]);
    expect(item.taxType).toBe(expected);
    const existing = product("1", "합성", { code: "SYN" });
    expect(planErpMaster([item], [existing]).matched[0].changed).toBe(true);
    expect(planErpMaster([item], [{ ...existing, taxType: "exempt" }]).matched[0].changed).toBe(false);
  });
  it("빈 값은 유지하고 모호하거나 충돌하는 값은 차단한다", () => {
    const parse = (tax: string, exempt: string) => parseErpMaster([["품목코드", "품목명", "과세구분", "면세여부"], ["SYN", "합성", tax, exempt]]);
    expect(parse("", "")[0].taxType).toBeUndefined();
    expect(parse("과세", "N")[0].taxType).toBe("taxable");
    expect(() => parse("과세", "Y")).toThrow(/과세구분/);
    expect(() => parse("미확인", "")).toThrow(/과세구분/);
  });
});
