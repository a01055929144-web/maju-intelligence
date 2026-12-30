import { purchaseShapes } from "./fixtures/customer-files/purchase-shapes";
import { describe, expect, it } from "vitest";
import { parseErpMaster } from "../domains/product/erp-master";
import { buildPurchaseSheet, parsePurchaseLines, suggestPurchaseMapping } from "../domains/pricing/purchase-import";
import { buildPurchaseDateRows, validPurchaseDateRows } from "../domains/pricing/purchase-cost-date";
import { customerMasterFields } from "../lib/sample-data";
import { JUNGANG_CUSTOMERS, JUNGANG_PRODUCT_MASTER, JUNGANG_PURCHASE } from "./fixtures/customer-files/jungang-shapes";

const plain = (matrix: readonly (readonly string[])[]) => matrix.map((row) => [...row]);

describe("고객사 실제 파일 모양 — 중앙식자재 (12/29)", () => {
  it("상품 마스터: 물품코드·물품명 머리글을 읽고 앞자리 0을 지킨다", () => {
    const rows = parseErpMaster(plain(JUNGANG_PRODUCT_MASTER));
    expect(rows.map((row) => row.code)).toEqual(["0001", "0003", "0005"]);
  });

  it("매입: 열을 자동으로 찾고, 문제 줄이 있어도 저장 가능한 행을 만든다", () => {
    const sheet = buildPurchaseSheet(plain(JUNGANG_PURCHASE));
    const mapping = suggestPurchaseMapping(sheet);
    expect(mapping.name).toBeDefined();
    expect(mapping.cost).toBeDefined();
    expect(mapping.purchaseDate).toBeDefined();
    const parsed = parsePurchaseLines(sheet, mapping, "auto");
    // 대표 12/29: 세액(부가세) 칸이 0이면 면세, 0보다 크면 과세.
    expect(mapping.vatAmount).toBeDefined();
    expect(parsed.lines.find((line) => line.name.startsWith("합성케찹"))?.taxType).toBe("taxable");
    expect(parsed.lines.filter((line) => !line.name.startsWith("합성케찹")).every((line) => line.taxType === "exempt")).toBe(true);
    const lines = parsed.lines.map((line, index) => ({ ...line, productId: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}` }));
    // 같은 이름은 같은 상품으로(화면의 상품 연결을 흉내 냄)
    const idByName = new Map<string, string>();
    const linked = lines.map((line) => { const id = idByName.get(line.name) || line.productId; idByName.set(line.name, id); return { ...line, productId: id }; });
    // 금액은 소수 둘째 자리까지(#2559)
    expect(linked.every((line) => Number(line.cost.toFixed(2)) === line.cost && Number(line.rawCost.toFixed(2)) === line.rawCost)).toBe(true);
    // 화면 기본 규칙 흉내: 같은 상품·날짜에 단가가 하나면 현재가로, 여러 개이거나 0원이면 보류
    const groups = new Map<string, typeof linked>();
    for (const line of linked) { const key = `${line.productId}|${line.purchaseDate}`; groups.set(key, [...(groups.get(key) || []), line]); }
    const selected: number[] = []; const held: number[] = [];
    for (const group of Array.from(groups.values())) {
      if (new Set(group.map((line) => line.cost)).size === 1 && group[0].cost > 0) selected.push(...group.map((line) => line.rowNumber));
      else held.push(group[0].rowNumber);
    }
    const rows = buildPurchaseDateRows(linked, selected, held);
    expect(validPurchaseDateRows(rows)).toBe(true);
    expect(rows.length).toBe(JUNGANG_PURCHASE.length - 1);
  });

  it("거래처: 메모·비밀번호 머리글이 업로드 양식 열로 연결된다", () => {
    const labels = customerMasterFields.flatMap((field) => [field.label, ...field.aliases]);
    for (const header of ["메모", "비밀번호"]) expect(labels).toContain(header);
    expect(JUNGANG_CUSTOMERS[0]).toContain("메모");
  });
});

it.each([
  ["물품명", "입고단가", "거래일자"],
  ["상품명", "매입단가", "입고일자"],
  ["품목명", "단가", "매입일자"],
  ["물품 명", "입고 단가", "구매 일자"],
])("합성 %s · %s · %s 열 순서가 달라도 원문 구매일을 유지한다", (name, cost, date) => {
  const sheet = buildPurchaseSheet([["합성 내역"], [date, "물품코드", cost, name], ["2026.10.01", "0007", "150", "합성"]]);
  const mapping = suggestPurchaseMapping(sheet);
  expect(mapping).toMatchObject({ purchaseDate: 0, code: 1, cost: 2, name: 3 });
  expect(parsePurchaseLines(sheet, mapping, "excluded").lines[0]).toMatchObject({
    rowNumber: 3, purchaseDate: "2026-10-01", code: "0007", cost: 150, name: "합성",
  });
});

it.each(purchaseShapes.map(matrix => ({ matrix })))("합성 매입 파일 $matrix.0", ({ matrix }) => {
  const sheet = buildPurchaseSheet(matrix);
  const mapping = suggestPurchaseMapping(sheet);
  const result = parsePurchaseLines(sheet, mapping, "excluded", undefined, "2027-01-01");
  expect(result.lines.map(line => [line.cost, line.purchaseDate])).toEqual([
    [1200, "2026-10-01"], [1200, matrix === purchaseShapes[2] ? "2026-10-02" : "2026-10-01"],
  ]);
  if (matrix === purchaseShapes[0]) expect(result.lines[0]).toMatchObject({ spec: "5kg", unit: "상자", vatAmount: 120 });
  if (matrix === purchaseShapes[1]) expect(result.lines[0]).toMatchObject({ quantity: -2, vatAmount: -240 });
  if (matrix === purchaseShapes[2]) {
    expect(result.issues).toEqual([
      { rowNumber: 3, reason: "구매일 누락 또는 형식 오류" },
      { rowNumber: 4, reason: "단가 형식 또는 범위 오류" },
    ]);
  }
});

it.each([
  ["2027-01-01", "12/28", "2026-12-28"],
  ["2026-12-28", "12/28", "2026-12-28"],
  ["2026-12-28", "12/29", "2025-12-29"],
  ["2026-12-28", "1/1", "2026-01-01"],
  ["2025-01-01", "2/29", "2024-02-29"],
  ["2026-01-01", "2/29", undefined],
])("업로드일 %s 기준 %s → %s", (today, value, expected) => {
  const sheet = buildPurchaseSheet([["상품명", "입고단가", "일자"], ["파", "1200", value]]);
  const result = parsePurchaseLines(sheet, suggestPurchaseMapping(sheet), "auto", undefined, today);
  expect(result.lines[0]?.purchaseDate).toBe(expected);
  if (!expected) expect(result.dateIssues).toEqual([2]);
});
