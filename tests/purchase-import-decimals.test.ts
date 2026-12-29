import { describe, expect, it } from "vitest";
import { parsePurchaseLines } from "../domains/pricing/purchase-import";

describe("매입 단가 소수 셋째 자리 (12/29 중앙식자재)", () => {
  it("단가를 원 단위 소수 둘째 자리로 반올림해 읽는다", () => {
    const sheet = { headers: ["품목명", "단가", "날짜"], rows: [{ rowNumber: 2, cells: ["합성레몬", "414.285", "2026.10.01"] }, { rowNumber: 3, cells: ["합성버섯", "294.117", "2026.10.02"] }] };
    const result = parsePurchaseLines(sheet as never, { name: 0, cost: 1, purchaseDate: 2 } as never, "excluded" as never);
    const lines = (result as { lines: Array<{ rawCost: number; cost: number }> }).lines;
    expect(lines.map((line) => line.rawCost)).toEqual([414.29, 294.12]);
    expect(lines.every((line) => Number(line.cost.toFixed(2)) === line.cost)).toBe(true);
  });
});
