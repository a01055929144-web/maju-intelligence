import { expect, test, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "../app/api/purchase-orders/route";

const read = vi.hoisted(() => vi.fn());
vi.mock("@/lib/store", () => ({ supabaseRequest: read }));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: async () => ({ ok: true, customerSession: { companyId: "sample", name: "합성" } }) }));
vi.mock("@/domains/pricing/access", () => ({ canManagePriceSheets: () => true }));
vi.mock("@/lib/order-fulfillment-feature", () => ({ orderFulfillmentEnabled: () => true }));
vi.mock("@/lib/product-suppliers", () => ({ listProductSupplierDirectory: async () => ({ suppliers: [{ id: "s", name: "합성" }], products: [] }) }));

test("발주 기본 OFF와 RPC 미적용은 기능을 숨긴다", async () => {
  const request = () => new NextRequest("https://sample.test/api/purchase-orders", {
    method: "POST", body: JSON.stringify({ action: "save", supplier: "합성", date: "2027-01-01", lines: [{ quantity: 1 }] }),
  });
  try {
    vi.stubEnv("PURCHASE_ORDERS_COMPANY_IDS", "");
    expect((await POST(request())).status).toBe(404);
    expect(read).not.toHaveBeenCalled();
    vi.stubEnv("PURCHASE_ORDERS_COMPANY_IDS", "sample");
    read.mockRejectedValueOnce(new Error("PGRST202"));
    expect(await (await POST(request())).json()).toEqual({ enabled: false });
    expect(read).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllEnvs();
  }
});
