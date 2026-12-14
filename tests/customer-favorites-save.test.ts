import { beforeEach, describe, expect, it, vi } from "vitest";

// Plain functions (not vi.fn) so a rejected call is only seen by the code under test.
const state: { calls: string[]; fail: Record<string, string> } = { calls: [], fail: {} };
vi.mock("@/lib/store", () => ({
  supabaseRequest: async (path: string) => {
    state.calls.push(path);
    if (state.fail[path]) throw new Error(state.fail[path]);
  },
}));

import { saveCustomerFixedItems } from "@/application/storefront/save-customer-fixed-items";

const input = { companyId: "c", customerId: "s", items: [{ productId: "p", defaultQuantity: null }] };
const save = () => saveCustomerFixedItems(input).then(() => "saved", (error: Error) => error.message);

describe("saveCustomerFixedItems", () => {
  beforeEach(() => { state.calls = []; state.fail = {}; });

  it("saves through the favourites function", async () => {
    expect(await save()).toBe("saved");
    expect(state.calls).toEqual(["rpc/save_customer_favorites_v2"]);
  });

  it("falls back to v1 only while v2 is not applied", async () => {
    state.fail["rpc/save_customer_favorites_v2"] = "PGRST202 Could not find the function public.save_customer_favorites_v2";
    expect(await save()).toBe("saved");
    expect(state.calls).toEqual(["rpc/save_customer_favorites_v2", "rpc/save_customer_fixed_items_v1"]);
  });

  it("does not hide other errors behind the fallback", async () => {
    state.fail["rpc/save_customer_favorites_v2"] = "customer_fixed_items_product_not_found";
    expect(await save()).toBe("customer_fixed_items_product_not_found");
    expect(state.calls).toEqual(["rpc/save_customer_favorites_v2"]);
  });
});
