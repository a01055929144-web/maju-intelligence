import { describe, expect, it } from "vitest";
import { holdZeroPriceRows } from "../application/pricing/purchase-zero-hold";

const line = (rowNumber: number, productId: string, cost: number, purchaseDate = "2026-11-07") => ({ rowNumber, productId, cost, purchaseDate });

describe("holdZeroPriceRows", () => {
  it("changes nothing without a selected zero row", () => {
    expect(holdZeroPriceRows([line(2, "a", 100), line(3, "b", 0)], [2])).toMatchObject({ zeroCount: 0, selectedRows: [2], heldRows: [] });
  });
  it("holds the whole product-day of a zero row and keeps the others", () => {
    const result = holdZeroPriceRows([line(2, "a", 0), line(3, "a", 0), line(4, "b", 200), line(5, "a", 90, "2026-11-01")], [2, 4, 5]);
    expect(result).toMatchObject({ zeroCount: 1, selectedRows: [4, 5], heldRows: [2] });
    expect(Array.from(result.productIds)).toEqual(["b", "a"]);
  });
});
