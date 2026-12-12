import { beforeEach, describe, expect, it, vi } from "vitest";

const supabaseRequest = vi.fn();

vi.mock("@/lib/store", () => ({ supabaseRequest }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: () => true }));
vi.mock("@/lib/product-catalog-admin", () => ({ listProductCatalogForAdmin: () => [] }));

describe("CX-162 confirmed Excel fulfillment source", () => {
  beforeEach(() => supabaseRequest.mockReset());

  it("includes only a route-applied import as an Excel fulfillment line", async () => {
    supabaseRequest.mockImplementation((path: string) => {
      if (!path) return [];
      if (path.startsWith("store_orders?")) return [];
      if (path.startsWith("delivery_route_import_batches?")) return [{ id: "batch-1" }];
      if (path.startsWith("delivery_route_import_rows?")) return [{
        id: "row-1", batch_id: "batch-1", customer_id: "store-1", product_key: "onion",
        product_name: "합성 양파", specification: "15kg", quantity: 3, unit: "망", memo: "합성 전표"
      }];
      if (path.startsWith("normalized_customers?")) return [{ id: "store-1", customer_name: "합성 매장", delivery_territory_id: null, delivery_vehicle: "1호차" }];
      throw new Error(`unexpected query: ${path}`);
    });

    const { readOrderFulfillment } = await import("@/lib/order-fulfillment-read");
    const lines = await readOrderFulfillment("company-1", "2026-12-01");

    expect(lines).toEqual([expect.objectContaining({ orderId: "excel:batch-1:row-1", source: "excel", productName: "합성 양파", quantity: 3 })]);
    expect(supabaseRequest.mock.calls.map(([path]) => path)).toContainEqual(expect.stringContaining("status=eq.confirmed&route_applied=eq.true"));
  });

  it("keeps an app order line request with its company-scoped A4 fulfillment row", async () => {
    supabaseRequest.mockImplementation((path: string) => {
      if (!path) return [];
      if (path.startsWith("store_orders?")) return [{
        id: "order-1", customer_id: "store-1", delivery_date: "2026-12-01", request_memo: "문 앞",
        store_order_lines: [{ product_id: "onion", product_name: "합성 양파", specification: "15kg", sales_unit: "망",
          quantity: 3, is_market_price: false, line_memo: "작은 양파", memo_tags: ["급함"] }],
      }];
      if (path.startsWith("delivery_route_import_batches?")) return [];
      if (path.startsWith("normalized_customers?")) return [{ id: "store-1", customer_name: "합성 매장", delivery_territory_id: null, delivery_vehicle: "1호차" }];
      throw new Error(`unexpected query: ${path}`);
    });

    const { readOrderFulfillment } = await import("@/lib/order-fulfillment-read");
    const lines = await readOrderFulfillment("company-1", "2026-12-01");

    expect(lines).toEqual([expect.objectContaining({ orderId: "order-1", productName: "합성 양파", requestMemo: "문 앞 · [급함] 작은 양파" })]);
    expect(supabaseRequest.mock.calls[0][0]).toContain("company_id=eq.company-1");
    expect(supabaseRequest.mock.calls[0][0]).toContain("line_memo,memo_tags");
  });
});
