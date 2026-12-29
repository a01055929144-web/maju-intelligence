import { describe, expect, it } from "vitest";
import { storeHomeOrderSummary } from "./store-home-order-summary";

describe("storeHomeOrderSummary", () => {
  it("summarizes only active orders for tomorrow", () => {
    expect(storeHomeOrderSummary([
      { delivery_date: "2026-12-02", status: "submitted", known_total: 12000, has_market_price: false, lines: [{}, {}] },
      { delivery_date: "2026-12-02", status: "cancelled", known_total: 9000, has_market_price: true, lines: [{}] },
      { delivery_date: "2026-12-03", status: "submitted", known_total: 5000, has_market_price: false, lines: [{}] },
    ], "2026-12-02")).toEqual({ itemCount: 2, knownTotal: 12000, hasMarketPrice: false });
  });

  it("returns null when tomorrow has no active order", () => {
    expect(storeHomeOrderSummary([], "2026-12-02")).toBeNull();
  });
});
