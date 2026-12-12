import { expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/store", () => ({ supabaseRequest: request }));
import { parseFixedOrderBoard, saveFixedOrderBoard } from "../application/storefront/save-fixed-order-board";

const a = "00000000-0000-0000-0000-000000000001";
const b = "00000000-0000-0000-0000-000000000002";

it("accepts one store-scoped ordered product list and rejects duplicates", () => {
  expect(parseFixedOrderBoard([a, b])).toEqual([a, b]);
  expect(parseFixedOrderBoard([a, a])).toBeNull();
  expect(parseFixedOrderBoard(["bad"])).toBeNull();
});

it("passes only verified scope and product order to the RPC", async () => {
  await saveFixedOrderBoard({ companyId: a, customerId: b, productIds: [b, a] });
  expect(request).toHaveBeenCalledWith("rpc/save_store_fixed_order_board_v1", expect.objectContaining({
    method: "POST", body: JSON.stringify({ p_company: a, p_customer: b, p_products: [b, a] }),
  }));
});
