import { describe, expect, it } from "vitest";
import { applyPriceProposals, buildPriceProposals } from "@/domains/pricing/aggressive-price-proposal";
import type { CatalogChoice, PrintLine } from "@/domains/pricing/document";

const line = (productId: string, price: number, promotionId: string | null = null): PrintLine => ({
  productId, displayName: `품목 ${productId}`, brand: "", spec: "", unit: "EA", price,
  taxType: "taxable", visible: true, promotionId, startsOn: null, endsOn: null, remaining: null, badge: "",
});

const item = (id: string, cost?: number): CatalogChoice => ({
  id, name: `관리 ${id}`, displayName: `품목 ${id}`, brand: "", spec: "", unit: "EA",
  price: 0, ...(cost === undefined ? {} : { cost }), taxType: "taxable",
});

describe("CX-159 aggressive price proposal", () => {
  it("compares purchase-cost proposals with the current draft without changing it", () => {
    const lines = [line("a", 1_300), line("promo", 900, "promotion")];
    const result = buildPriceProposals(lines, [item("a", 1_000), item("promo", 500)], 20);

    expect(result).toEqual([{ productId: "a", name: "품목 a", cost: 1_000, currentPrice: 1_300, proposedPrice: 1_200, difference: -100 }]);
    expect(lines[0].price).toBe(1_300);
  });

  it("applies only reviewed proposal prices to a new draft value", () => {
    const lines = [line("a", 1_300), line("b", 2_000)];
    const proposals = buildPriceProposals(lines, [item("a", 1_000)], 20);

    expect(applyPriceProposals(lines, proposals).map((entry) => entry.price)).toEqual([1_200, 2_000]);
    expect(lines.map((entry) => entry.price)).toEqual([1_300, 2_000]);
  });

  it("rejects an invalid target margin and omits products without cost permission", () => {
    expect(() => buildPriceProposals([line("a", 1_000)], [item("a", 700)], -1)).toThrow("0~1000%");
    expect(buildPriceProposals([line("a", 1_000)], [item("a")], 10)).toEqual([]);
  });
});
