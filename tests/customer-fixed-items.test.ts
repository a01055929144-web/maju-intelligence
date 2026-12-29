import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/store", () => ({ supabaseRequest: vi.fn() }));
import { parseCustomerFixedItems } from "@/application/storefront/save-customer-fixed-items";

const a = "00000000-0000-0000-0000-000000000101";

describe("parseCustomerFixedItems", () => {
  it("keeps order and treats a missing quantity as none", () => {
    expect(parseCustomerFixedItems([{ productId: a, defaultQuantity: 2.5 }, { productId: a.replace("101", "102") }]))
      .toEqual([{ productId: a, defaultQuantity: 2.5 }, { productId: a.replace("101", "102"), defaultQuantity: null }]);
    expect(parseCustomerFixedItems([])).toEqual([]);
  });
  it("rejects the whole list on one bad entry", () => {
    for (const bad of [null, {}, [null], [{ productId: "x" }], [{ productId: a, defaultQuantity: 0 }],
      [{ productId: a, defaultQuantity: 1.0001 }], [{ productId: a, defaultQuantity: "3" }], [{ productId: a }, { productId: a }],
      Array.from({ length: 101 }, () => ({ productId: a }))]) {
      expect(parseCustomerFixedItems(bad)).toBeNull();
    }
  });
});
