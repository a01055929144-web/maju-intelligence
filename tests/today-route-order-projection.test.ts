import { afterEach, describe, expect, it, vi } from "vitest";
import { loadTodayRouteOrderProjection, projectOrderRefsOntoExistingRoute } from "../application/route/today-route-order-projection";
import { buildOrderRouteConsumer } from "../application/delivery/order-route-consumer";
import type { RoutePlan } from "../lib/store";

const routePlan: RoutePlan = {
  groups: [{ region: "서울", stops: [{ id: "customer-a", name: "기존 코스", region: "서울", score: 80, status: "today", expectedRevenue: 10, order: 1 }], expectedRevenue: 10, totalDistanceKm: 1, totalDurationMinutes: 10 }],
  source: "supabase",
  totalDistanceKm: 1,
  totalDurationMinutes: 10,
  totalExpectedRevenue: 10,
  totalStops: 1
};

afterEach(() => vi.unstubAllEnvs());

describe("today route order projection", () => {
  it("keeps the manual route and attaches exact order IDs and revisions without auto-assigning orders", () => {
    const orderRead = buildOrderRouteConsumer({
      companyId: "company-a",
      deliveryDate: "2026-11-08",
      existingCustomerIds: ["customer-a"],
      candidates: [
        { companyId: "company-a", customerId: "customer-a", orderId: "order-a", orderRevision: 2, deliveryDate: "2026-11-08", destination: { customerName: "기존 코스", address: "서울" } },
        { companyId: "company-a", customerId: "customer-a", orderId: "order-b", orderRevision: 3, deliveryDate: "2026-11-08", destination: { customerName: "기존 코스", address: "서울" } },
        { companyId: "company-a", customerId: "customer-unassigned", orderId: "order-c", orderRevision: 1, deliveryDate: "2026-11-08", destination: { customerName: "미배정", address: "부산" } }
      ]
    });

    const projected = projectOrderRefsOntoExistingRoute(routePlan, orderRead, false, new Map([
      ["order-a", [{ productName: "양파", quantity: 2, unit: "망" }]],
      ["order-b", [{ productName: "대파", quantity: 1, specification: "1kg", unit: "단" }]]
    ]), { requestMemosByOrderId: new Map([["order-a", "후문 도착 전에 연락"], ["order-b", "후문 도착 전에 연락"]]) });
    expect(projected.totalStops).toBe(1);
    expect(projected.groups[0].stops).toEqual([expect.objectContaining({
      id: "customer-a",
      deliveryDestination: { customerName: "기존 코스", address: "서울" },
      orderIds: ["order-a", "order-b"],
      orderLines: [{ productName: "양파", quantity: 2, unit: "망" }, { productName: "대파", quantity: 1, specification: "1kg", unit: "단" }],
      orderRequestMemos: ["후문 도착 전에 연락"],
      orderRevisions: { "order-a": 2, "order-b": 3 },
      orderDeliveryDates: { "order-a": "2026-11-08", "order-b": "2026-11-08" }
    })]);
  });

  it("adds an unassigned order store to the manager course without exposing it to the driver projection", () => {
    const orderRead = buildOrderRouteConsumer({
      companyId: "company-a", deliveryDate: "2026-11-08", existingCustomerIds: [],
      candidates: [{ companyId: "company-a", customerId: "customer-new", orderId: "order-new", orderRevision: 1, deliveryDate: "2026-11-08", destination: { customerName: "새 주문 매장", address: "서울 강남구", addressDetail: "2층" } }]
    });
    expect(projectOrderRefsOntoExistingRoute(routePlan, orderRead).totalStops).toBe(1);
    const manager = projectOrderRefsOntoExistingRoute(routePlan, orderRead, true);
    expect(manager.totalStops).toBe(2);
    expect(manager.groups.at(-1)?.stops[0]).toMatchObject({ id: "customer-new", region: "배정 필요", status: "assignment-required", address: "서울 강남구 2층", orderIds: ["order-new"] });
  });

  it("uses the territory's single active route unit as the next-delivery candidate", () => {
    const orderRead = buildOrderRouteConsumer({
      companyId: "company-a", deliveryDate: "2026-12-01", existingCustomerIds: [],
      candidates: [{ companyId: "company-a", customerId: "customer-new", orderId: "order-new", orderRevision: 1, deliveryDate: "2026-12-01", destination: { customerName: "새 주문 매장", address: "서울 강남구" } }]
    });
    const manager = projectOrderRefsOntoExistingRoute(routePlan, orderRead, true, new Map(), {
      customerTerritoryById: new Map([["customer-new", "territory-a"]]),
      routeUnits: [{ id: "unit-a", companyId: "company-a", territoryId: "territory-a", territoryName: "동부", name: "동부 1호차", currentVehicleName: "1호차", defaultDriverName: "기사 A", isActive: true, createdAt: "", updatedAt: "" }]
    });
    expect(manager.groups.at(-1)?.stops[0]).toMatchObject({
      id: "customer-new", region: "동부", status: "route-candidate", deliveryDriver: "기사 A", deliveryVehicle: "1호차"
    });
  });

  it("does no read and returns the original route while the company rollout is off", async () => {
    const request = vi.fn();
    const result = await loadTodayRouteOrderProjection("company-a", routePlan, "2026-11-08", request);
    expect(result).toEqual({ routePlan, status: "off" });
    expect(request).not.toHaveBeenCalled();
  });

  it("fails closed on permission or schema errors and preserves the manual route", async () => {
    vi.stubEnv("FEATURE_STAGE_D_ORDER_IDS_COMPANY_IDS", "company-a");
    const result = await loadTodayRouteOrderProjection("company-a", routePlan, "2026-11-08", vi.fn().mockRejectedValue(new Error("permission denied")));
    expect(result).toEqual({ routePlan, status: "unavailable" });
  });

  it("reads only the session company and service date", async () => {
    vi.stubEnv("FEATURE_STAGE_D_ORDER_IDS_COMPANY_IDS", "company-a");
    const request = vi.fn().mockResolvedValue([]);
    const result = await loadTodayRouteOrderProjection("company-a", routePlan, "2026-11-08", request);
    expect(result.status).toBe("ready");
    expect(request.mock.calls[0][0]).toContain("company_id=eq.company-a&delivery_date=lte.2026-11-08");
    expect(request.mock.calls[0][0]).toContain("request_memo");
    expect(request.mock.calls[0][0]).toContain("store_order_lines(product_name,specification,sales_unit,quantity)");
    expect(request.mock.calls[0][0]).not.toContain("delivery_recipient_phone_snapshot");
  });

  it("projects an overdue received order and queries only confirmed delivery states", async () => {
    vi.stubEnv("FEATURE_STAGE_D_ORDER_IDS_COMPANY_IDS", "company-a");
    const request = vi.fn(async <T>(path: string): Promise<T> => {
      if (path.startsWith("store_orders") && path.includes("status=in.")) return [{
        id: "received-old", company_id: "company-a", customer_id: "customer-old", delivery_date: "2026-11-07", revision: 2, status: "received",
        delivery_customer_name_snapshot: "지난 확인 주문", delivery_address_snapshot: "서울 중구", delivery_address_detail_snapshot: "1층",
        delivery_recipient_phone_snapshot: null, delivery_loading_position_snapshot: null
      }] as T;
      return [] as T;
    });

    const result = await loadTodayRouteOrderProjection("company-a", routePlan, "2026-11-08", request, { includeUnassigned: true });
    expect(result.routePlan.groups.at(-1)?.stops).toEqual([expect.objectContaining({
      id: "customer-old", orderIds: ["received-old"], orderDeliveryDates: { "received-old": "2026-11-07" }, status: "assignment-required"
    })]);
    expect(request.mock.calls[0][0]).toContain("status=in.(received,in_delivery)");
  });

  it("selects the earliest upcoming delivery date when the dashboard date is omitted", async () => {
    vi.stubEnv("FEATURE_STAGE_D_ORDER_IDS_COMPANY_IDS", "company-a");
    const request = vi.fn(async <T>(path: string): Promise<T> => {
      if (path.includes("delivery_date=gte.")) return [{ delivery_date: "2026-12-01" }] as T;
      if (path.startsWith("store_orders")) return [{
        id: "order-next", company_id: "company-a", customer_id: "customer-next", delivery_date: "2026-12-01", revision: 1, status: "received",
        delivery_customer_name_snapshot: "다음 배송 매장", delivery_address_snapshot: "서울", delivery_address_detail_snapshot: null,
        delivery_recipient_phone_snapshot: null, delivery_loading_position_snapshot: null
      }] as T;
      return [] as T;
    });
    const result = await loadTodayRouteOrderProjection("company-a", routePlan, undefined, request, { includeUnassigned: true });
    expect(result.routePlan.groups.at(-1)?.stops[0]).toMatchObject({ id: "customer-next", orderDeliveryDates: { "order-next": "2026-12-01" } });
    expect(request.mock.calls[1][0]).toContain("delivery_date=lte.2026-12-01");
  });

  it("keeps the projected manual route but exposes a completion-history permission error", async () => {
    vi.stubEnv("FEATURE_STAGE_D_ORDER_IDS_COMPANY_IDS", "company-a");
    const request = vi.fn(async <T>(path: string): Promise<T> => {
      if (path.startsWith("store_orders") && path.includes("status=in.")) return [{
        id: "order-a", company_id: "company-a", customer_id: "customer-a", delivery_date: "2026-11-08", revision: 2, status: "in_delivery",
        delivery_customer_name_snapshot: "기존 코스", delivery_address_snapshot: "서울",
        delivery_address_detail_snapshot: null, delivery_recipient_phone_snapshot: null, delivery_loading_position_snapshot: null
      }] as T;
      throw new Error("permission denied");
    });

    const result = await loadTodayRouteOrderProjection("company-a", routePlan, "2026-11-08", request);
    expect(result.status).toBe("unavailable");
    expect(result.routePlan.groups[0].stops[0]).toMatchObject({ id: "customer-a", orderIds: ["order-a"] });
  });
});
