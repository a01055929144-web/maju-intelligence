import { describe, expect, it } from "vitest";
import { aliasKey, masterSourceKeys, matchByAlias, type CostProduct } from "../domains/pricing/purchase-cost";
import { splitNameSpec, buildPurchaseSheet, parsePurchaseLines, suggestPurchaseMapping } from "../domains/pricing/purchase-import";
import { JUNGANG_PURCHASE } from "./fixtures/customer-files/jungang-shapes";

// 저장소 코드(lib/pricing/purchase-cost-repository.ts)와 같은 방식으로 마스터 상품의 키를 만든다.
function masterProduct(id: string, source: string): CostProduct {
  const keys = masterSourceKeys(source);
  return { id, code: id, name: keys.name, spec: keys.spec, unit: keys.unit, cost: 0, createdAt: "", hidden: true, sourceOnly: true,
    supplierRawKey: keys.supplierRawKey, supplierRawKeyAlt: keys.supplierRawKeyAlt } as CostProduct;
}

describe("마스터 상품 ↔ 품목명·규격이 나뉜 매입 파일 (12/29 중앙식자재 중복 등록)", () => {
  it("\"품목명 [규격]\" 마스터를 나뉜 열의 매입 줄과 연결한다", () => {
    const sheet = buildPurchaseSheet(JUNGANG_PURCHASE.map((row) => [...row]));
    const line = parsePurchaseLines(sheet, suggestPurchaseMapping(sheet), "auto").lines[0];
    const master = masterProduct("m1", `${line.rawName} [${line.spec}]`);
    expect(matchByAlias(aliasKey(line.rawName, line.spec, line.unit), line.supplier, [master])?.id).toBe("m1");
  });
  it("규격이 다른 마스터와는 연결하지 않는다", () => {
    const sheet = buildPurchaseSheet(JUNGANG_PURCHASE.map((row) => [...row]));
    const line = parsePurchaseLines(sheet, suggestPurchaseMapping(sheet), "auto").lines[0];
    const other = masterProduct("m2", `${line.rawName} [EA(9KG)]`);
    expect(matchByAlias(aliasKey(line.rawName, line.spec, line.unit), line.supplier, [other])).toBeNull();
  });

  it("규격이 단위뿐인 마스터(\"가스점화기 [EA]\")도 나뉜 열 줄과 연결한다", () => {
    const sheet = buildPurchaseSheet([["거래처명", "날짜", "품목명", "규격", "수량", "단가"], ["합성상사", "2026.10.05", "합성점화기", "EA", "1", "1500"], ["합성청과", "2026.10.05", "합성배추", "망", "2", "3000"]]);
    const lines = parsePurchaseLines(sheet, suggestPurchaseMapping(sheet), "auto").lines;
    const products = [masterProduct("a", "합성점화기 [EA]"), masterProduct("b", "합성배추 [망]")];
    expect(lines.map((line) => matchByAlias(aliasKey(line.rawName, line.spec, line.unit), line.supplier, products)?.id)).toEqual(["a", "b"]);
  });
});
