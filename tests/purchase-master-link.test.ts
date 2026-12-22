import { describe, expect, it } from "vitest";
import { aliasKey, findDuplicateSuspects, matchCostImportRow, type CostProduct } from "../domains/pricing/purchase-cost";
import { newProductSourceRows, type PurchaseImportLine } from "../domains/pricing/purchase-import";
import { relinkedPriceHolds, type DatedPurchaseLine } from "../domains/pricing/purchase-cost-date";

const product = (id: string, unit: string, over: Partial<CostProduct> = {}): CostProduct => ({
  id, code: "", name: "합성 번", spec: "720g", unit, cost: 100, supplierName: "합성상사", supplierProductId: `sp-${id}`,
  supplierRawKey: aliasKey("합성 번", "720g(60g*12)", unit), ...over,
});
const row = (unit = "") => ({ code: "", name: "합성 번", spec: "720g(60g*12)", unit, supplier: "합성상사", cost: 100 });

describe("상품관리 연결 우선", () => {
  it("상품관리 규격이 줄어 저장돼도 확정된 매입처 원문으로 찾는다", () => {
    expect(matchCostImportRow(row(), [product("a", "EA")])?.id).toBe("a");
    expect(matchCostImportRow(row("EA"), [product("a", "EA")])?.supplierProductId).toBe("sp-a");
  });
  it("단위가 다르거나 상품이 둘이면 추정하지 않는다", () => {
    expect(matchCostImportRow(row("BOX"), [product("a", "EA")])).toBeNull();
    expect(matchCostImportRow(row(), [product("a", "EA"), product("b", "KG")])).toBeNull();
    expect(matchCostImportRow(row("KG"), [product("a", "EA"), product("b", "KG")])?.id).toBe("b");
  });
  it("다른 매입처의 원문 연결은 쓰지 않는다", () => {
    expect(matchCostImportRow({ ...row(), supplier: "다른상사" }, [product("a", "EA")])).toBeNull();
  });
});

describe("저장 중 기존 상품에 연결된 행의 가격 보류", () => {
  const line = (rowNumber: number, productId: string, cost: number) => ({ rowNumber, productId, cost, purchaseDate: "2026-12-01" }) as DatedPurchaseLine;
  it("급변과 같은 날 다른 단가만 보류하고 미가격·정상 변동은 통과한다", () => {
    const lines = [line(1, "jump", 500), line(2, "ok", 110), line(3, "new", 900), line(4, "two", 100), line(5, "two", 105), line(6, "untouched", 900)];
    const costs = new Map([["jump", 100], ["ok", 100], ["new", 0], ["two", 100], ["untouched", 100]]);
    const relinked = new Set([1, 2, 3, 5]);
    expect(relinkedPriceHolds(lines, relinked, costs, new Set([1, 2, 3, 4, 5, 6]), new Set())).toEqual([1, 4, 5]);
    // 사용자가 같은 날 단가 하나를 골랐거나 이미 보류했으면 그 선택을 바꾸지 않는다.
    expect(relinkedPriceHolds(lines, relinked, costs, new Set([2, 3, 5]), new Set())).toEqual([]);
    expect(relinkedPriceHolds(lines, relinked, costs, new Set([2, 3]), new Set([4]))).toEqual([]);
    // 고른 행과 보류한 행이 같은 상품으로 합쳐지면 저장이 막히지 않게 함께 보류한다.
    expect(relinkedPriceHolds(lines, relinked, costs, new Set([5]), new Set([4]))).toEqual([4, 5]);
  });
});

describe("이번 업로드에서 새 상품 삭제", () => {
  const line = (rowNumber: number, over: Partial<PurchaseImportLine & { productId: string }> = {}) => ({ rowNumber, code: "", rawName: "합성 배추 [망]", spec: "", unit: "망", sourceUnit: "망", supplier: "합성상사", ...over }) as PurchaseImportLine & { productId?: string };
  const row = { rowId: "2", code: "", rawName: "합성 배추 [망]", fileSpec: "", fileUnit: "망", supplier: "합성상사" };
  it("같은 새 상품의 모든 날짜 행을 지우고 연결된 행·다른 매입처·다른 단위는 남긴다", () => {
    const lines = [line(2), line(3, { unit: "EA" }), line(4, { productId: "p" }), line(5, { supplier: "다른상사" }), line(6, { sourceUnit: "단", unit: "단" }), line(7, { code: "X" })];
    expect(newProductSourceRows(lines, [row])).toEqual([2, 3]);
  });
  it("코드가 있으면 코드로 찾는다", () => {
    expect(newProductSourceRows([line(8, { code: "A", rawName: "이름 변경" }), line(9, { code: "B" })], [{ ...row, rowId: "1", code: "A" }])).toEqual([8]);
  });
});

it("숨긴 상품은 중복 의심 연결 후보로 제안하지 않는다", () => {
  const row2 = { name: "합성 번", spec: "720g", unit: "EA" };
  expect(findDuplicateSuspects(row2, [product("a", "EA")])).toHaveLength(1);
  expect(findDuplicateSuspects(row2, [product("a", "EA", { hidden: true })])).toHaveLength(0);
});
