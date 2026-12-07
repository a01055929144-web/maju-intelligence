import { describe, expect, it } from "vitest";
import { countAffectedDocuments, countSalePriceChanges } from "../application/pricing/purchase-save-impact";
import type { PriceItem } from "../domains/pricing/price-rules";

const item = (id: string, extra: Partial<PriceItem> = {}): PriceItem => ({ id, name: id, category: "", groupId: null, itemMargin: null, cost: 100, price: 110, appliedCost: 100, appliedMargin: 10, appliedRounding: 10, active: true, directPrice: null, ...extra });
const rules = { groups: [], categories: [], defaultMargin: 10, defaultRounding: 10 };

describe("purchase save impact", () => {
  it("counts only margin-priced active items whose sale price would move", () => {
    const items = [item("up"), item("same"), item("direct", { directPrice: 500 }), item("off", { active: false }), item("untouched")];
    expect(countSalePriceChanges(items, rules, new Map([["up", 200], ["same", 100], ["direct", 200], ["off", 200]]))).toBe(1);
  });
  it("counts each document once", () => {
    const documents = [{ content: { lines: [{ productId: "a" }, { productId: "b" }] } }, { content: { lines: [{ productId: "c" }] } }];
    expect(countAffectedDocuments(documents, new Set(["a", "b"]))).toBe(1);
  });
});
