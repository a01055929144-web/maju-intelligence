import { buildOrderRouteConsumer, type OrderRouteConsumerResult } from "../delivery/order-route-consumer";
import { toOrderDeliveryCandidates, type StoreOrderDeliveryRow } from "../delivery/store-order-delivery-adapter";
import { isFeatureEnabled } from "../../lib/feature-flags";
import { supabaseRequest, type RoutePlan, type RoutePlanGroup, type RoutePlanStop } from "../../lib/store";
import type { DeliveryRouteUnit } from "../../domains/delivery/route-unit";
import { loadTodayRouteCompletionReadModel, type RouteCompletionSummary } from "./today-route-completion-read-model";

export type RouteOrderLinkStatus = "off" | "ready" | "partial" | "unavailable";
export type RouteOrderLine = { productName: string; quantity: number; specification?: string; unit: string };
export type RouteOrderFields = { completionHistory?: RouteCompletionSummary[]; deliveryDestination?: { address: string; addressDetail?: string; customerName: string; loadingPosition?: string }; orderIds?: string[]; orderLines?: RouteOrderLine[]; orderRequestMemos?: string[]; orderRevisions?: Record<string, number>; orderDeliveryDates?: Record<string, string> };
export type OrderLinkedRoutePlan = Omit<RoutePlan, "groups"> & {
  groups: Array<Omit<RoutePlanGroup, "stops"> & { stops: Array<RoutePlanStop & RouteOrderFields> }>;
};

export function projectOrderRefsOntoExistingRoute(
  routePlan: RoutePlan,
  orderRead: OrderRouteConsumerResult,
  includeUnassigned = false,
  linesByOrderId: ReadonlyMap<string, RouteOrderLine[]> = new Map(),
  assignments: { customerTerritoryById?: ReadonlyMap<string, string>; requestMemosByOrderId?: ReadonlyMap<string, string>; routeUnits?: DeliveryRouteUnit[] } = {},
): OrderLinkedRoutePlan {
  const existingIds = new Set(routePlan.groups.flatMap((group) => group.stops.map((stop) => stop.id)));
  const activeUnitsByTerritory = new Map<string, DeliveryRouteUnit[]>();
  for (const unit of assignments.routeUnits || []) {
    if (unit.isActive) activeUnitsByTerritory.set(unit.territoryId, [...(activeUnitsByTerritory.get(unit.territoryId) || []), unit]);
  }
  const unassigned = includeUnassigned ? Object.values(orderRead.orderRefsByCustomerId)
    .filter((order) => !order.conflict && !existingIds.has(order.customerId))
    .map((order, index): RoutePlanStop & RouteOrderFields => {
      const territoryId = assignments.customerTerritoryById?.get(order.customerId);
      const units = territoryId ? activeUnitsByTerritory.get(territoryId) || [] : [];
      const unit = units.length === 1 && units[0].defaultDriverName && units[0].currentVehicleName ? units[0] : undefined;
      const address = [order.destination.address, order.destination.addressDetail].filter(Boolean).join(" ");
      return {
        id: order.customerId,
        name: order.destination.customerName,
        region: unit?.territoryName || "배정 필요",
        score: 50,
        reasons: ["확인된 주문", unit ? `${unit.name} 자동 후보` : "코스 배정 필요"],
        status: unit ? "route-candidate" : "assignment-required",
        expectedRevenue: 0,
        address,
        deliveryAddress: address,
        deliveryArea: unit?.territoryName,
        deliveryDriver: unit?.defaultDriverName,
        deliveryVehicle: unit?.currentVehicleName,
        order: 10000 + index,
        orderIds: order.orderIds,
        orderLines: order.orderIds.flatMap((orderId) => linesByOrderId.get(orderId) || []),
        orderRequestMemos: Array.from(new Set(order.orderIds.map((orderId) => assignments.requestMemosByOrderId?.get(orderId)?.trim()).filter((memo): memo is string => Boolean(memo)))),
        orderRevisions: order.orderRevisions,
        orderDeliveryDates: order.orderDeliveryDates,
      };
    }) : [];
  const groups = routePlan.groups.map((group) => ({
    ...group,
    stops: group.stops.map((stop) => {
      const order = orderRead.orderRefsByCustomerId[stop.id];
      return order && !order.conflict
        ? { ...stop, deliveryDestination: order.destination, orderIds: order.orderIds, orderLines: order.orderIds.flatMap((orderId) => linesByOrderId.get(orderId) || []), orderRequestMemos: Array.from(new Set(order.orderIds.map((orderId) => assignments.requestMemosByOrderId?.get(orderId)?.trim()).filter((memo): memo is string => Boolean(memo)))), orderRevisions: order.orderRevisions, orderDeliveryDates: order.orderDeliveryDates }
        : stop;
    })
  }));
  Map.groupBy(unassigned, (stop) => stop.region).forEach((stops, region) => {
    groups.push({ region, stops, expectedRevenue: 0, totalDistanceKm: 0, totalDurationMinutes: 0 });
  });
  return {
    ...routePlan,
    groups,
    totalStops: routePlan.totalStops + unassigned.length,
  };
}

export async function loadTodayRouteOrderProjection(
  companyId: string,
  routePlan: RoutePlan,
  date?: string,
  request = supabaseRequest,
  options: { includeUnassigned?: boolean; routeUnits?: DeliveryRouteUnit[] } = {},
): Promise<{ routePlan: OrderLinkedRoutePlan; status: RouteOrderLinkStatus }> {
  if (!isFeatureEnabled("STAGE_D_ORDER_IDS", companyId)) return { routePlan, status: "off" };

  try {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
    const upcoming = date ? [] : await request<Array<{ delivery_date: string }>>(
      `store_orders?select=delivery_date&company_id=eq.${encodeURIComponent(companyId)}&delivery_date=gte.${today}&status=in.(received,in_delivery)&order=delivery_date.asc&limit=1`
    );
    const routeDate = date || upcoming[0]?.delivery_date || today;
    const rows = await request<StoreOrderDeliveryRow[]>(
      `store_orders?select=id,company_id,customer_id,delivery_date,revision,status,request_memo,delivery_customer_name_snapshot,delivery_address_snapshot,delivery_address_detail_snapshot,delivery_loading_position_snapshot,store_order_lines(product_name,specification,sales_unit,quantity)&company_id=eq.${encodeURIComponent(companyId)}&delivery_date=lte.${routeDate}&status=in.(received,in_delivery)&limit=1000`
    );
    const deliveryRead = toOrderDeliveryCandidates(rows);
    const orderRead = buildOrderRouteConsumer({
      candidates: deliveryRead.candidates,
      companyId,
      deliveryDate: routeDate,
      existingCustomerIds: routePlan.groups.flatMap((group) => group.stops.map((stop) => stop.id)),
      includeOverdue: true,
    });
    const customerIds = Object.keys(orderRead.orderRefsByCustomerId);
    const customerRows = options.routeUnits?.length && customerIds.length ? await request<Array<{ delivery_territory_id: string | null; id: string }>>(
      `normalized_customers?select=id,delivery_territory_id&company_id=eq.${encodeURIComponent(companyId)}&id=in.(${customerIds.map(encodeURIComponent).join(",")})&limit=1000`
    ) : [];
    const projected = projectOrderRefsOntoExistingRoute(routePlan, orderRead, options.includeUnassigned, new Map(rows.map((row) => [row.id, (row.store_order_lines || []).map((line) => ({ productName: line.product_name, quantity: Number(line.quantity), ...(line.specification ? { specification: line.specification } : {}), unit: line.sales_unit }))])), {
      customerTerritoryById: new Map(customerRows.filter((row) => row.delivery_territory_id).map((row) => [row.id, row.delivery_territory_id!])),
      requestMemosByOrderId: new Map(rows.filter((row) => row.request_memo?.trim()).map((row) => [row.id, row.request_memo!.trim()])),
      routeUnits: options.routeUnits,
    });
    const completions = await loadTodayRouteCompletionReadModel(companyId, projected, routeDate, request);
    return {
      routePlan: {
        ...projected,
        groups: projected.groups.map((group) => ({
          ...group,
          stops: group.stops.map((stop) => completions.byCustomerId[stop.id]?.length
            ? { ...stop, completionHistory: completions.byCustomerId[stop.id] }
            : stop)
        }))
      },
      status: completions.status === "unavailable"
        ? "unavailable"
        : deliveryRead.blocked.length || orderRead.blockedCustomerIds.length ? "partial" : "ready"
    };
  } catch {
    return { routePlan, status: "unavailable" };
  }
}
