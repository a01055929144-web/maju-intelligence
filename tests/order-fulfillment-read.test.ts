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

  it("uses the selected day's confirmed course per vehicle for app and Excel stops", async () => {
    supabaseRequest.mockImplementation(async (path: string) => {
      if (!path) return [];
      if (path.startsWith("store_orders?")) return ["a", "c", "d"].map(id => ({
        id, customer_id: id, delivery_date: path.split("delivery_date=eq.")[1].slice(0, 10),
        store_order_lines: [{ product_id: "item", product_name: "합성", quantity: 1 }],
      }));
      if (path.startsWith("delivery_route_import_batches?")) return [{ id: "batch" }];
      if (path.startsWith("delivery_route_import_rows?")) return [{
        id: "row", batch_id: "batch", customer_id: "b", product_name: "합성", quantity: 1,
      }];
      if (path.startsWith("normalized_customers?")) return ["a", "b", "c", "d"].map(id => ({
        id, customer_name: id === "c" ? "a" : id, delivery_vehicle: id === "d" ? "2" : "1",
        delivery_manager: id === "d" ? "second" : "first",
      }));
      if (path.startsWith("route_plan_confirmations?")) {
        expect(path).toContain("company_id=eq.synthetic");
        return [
          { driver_name: "first", customer_ids: path.endsWith("2026-12-01") ? ["b", "a"] : ["a", "b"] },
          { driver_name: "second", customer_ids: ["d"] },
        ];
      }
      throw new Error("unexpected query");
    });
    const { readOrderFulfillment } = await import("@/lib/order-fulfillment-read");
    const { numberFulfillmentStops } = await import("@/domains/order/fulfillment");
    async function sheet(date: string) {
      const rows = await readOrderFulfillment("synthetic", date);
      return numberFulfillmentStops(rows).map(row => [row.customerId, row.stopNumber]);
    }
    expect(await sheet("2026-12-01")).toEqual([["b", 1], ["a", 2], ["c", 3], ["d", 1]]);
    expect(await sheet("2026-12-02")).toEqual([["a", 1], ["b", 2], ["c", 3], ["d", 1]]);
    expect(supabaseRequest.mock.calls.map(([path]) => path)).toContainEqual(expect.stringContaining("route_date=eq.2026-12-02"));
  });
});

describe("OPS-37 · 오늘 회사 마감 이후 선택 배송일의 새 주문", () => {
  const date = "2099-01-01";
  const company = "fixture-company";
  const initial = { delivery_date: date, status: "submitted", submitted_at: "2098-12-31T07:59:59Z" };
  const atClose = { ...initial, status: "received", submitted_at: "2098-12-31T08:00:00Z" };
  const late = { ...initial, submitted_at: "2098-12-31T17:00:00.001+09:00" };
  const now = new Date("2098-12-31T17:10:00+09:00");
  beforeEach(() => {
    supabaseRequest.mockReset();
    supabaseRequest.mockImplementation(async (path: string) => {
      if (!path.includes("company_id=eq." + company)) throw new Error("company");
      if (path.startsWith("store_order_settings?")) return [{ cutoff_days_before: 1, cutoff_time: "17:00:00" }];
      if (path.startsWith("store_orders?")) return [
        initial, atClose, late, { ...late, delivery_date: "2099-01-02" },
        { ...initial, submitted_at: "invalid" }, { ...initial, submitted_at: "2098-12-31T09:00:00Z" },
      ];
      throw new Error("unexpected query");
    });
  });

  it("includes the cutoff instant and counts each order once without changing dispatch totals", async () => {
    const { readOrderFulfillmentOverview } = await import("@/lib/order-fulfillment-read");
    const summary = await readOrderFulfillmentOverview(company, date, now);
    expect(summary).toEqual({ deliveryDate: date, confirmedCount: 1, needsConfirmationCount: 4, afterCutoffCount: 2 });
    expect(supabaseRequest.mock.calls[0][0]).toContain("status=in.(submitted,received)");
    expect(supabaseRequest.mock.calls[0][0]).toContain("submitted_at");
    expect(JSON.stringify(summary)).not.toContain("submitted_at");
    expect(supabaseRequest.mock.calls.every(args => args.length === 1)).toBe(true);
  });

  it.each([
    [date, "2098-12-31T16:59:59+09:00"],
    [date, "2099-01-01T00:00:00+09:00"],
    ["2099-01-02", "2098-12-31T17:10:00+09:00"],
  ])("hides a different cutoff on %s at %s", async (selected, instant) => {
    const { readOrderFulfillmentOverview } = await import("@/lib/order-fulfillment-read");
    expect(await readOrderFulfillmentOverview(company, selected, new Date(instant))).not.toHaveProperty("afterCutoffCount");
  });

  it("keeps the original totals when cutoff settings are unavailable", async () => {
    const { readOrderFulfillmentOverview } = await import("@/lib/order-fulfillment-read");
    supabaseRequest.mockResolvedValueOnce([atClose]).mockRejectedValueOnce(new Error("unavailable"));
    expect(await readOrderFulfillmentOverview(company, date, now)).toEqual({
      deliveryDate: date, confirmedCount: 1, needsConfirmationCount: 0,
    });
  });
});
