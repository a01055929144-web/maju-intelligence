import { buildOrderRouteConsumer, type OrderRouteConsumerResult } from "../delivery/order-route-consumer";
import { toOrderDeliveryCandidates, type StoreOrderDeliveryRow } from "../delivery/store-order-delivery-adapter";
import { isFeatureEnabled } from "../../lib/feature-flags";
import { supabaseRequest, type RoutePlan, type RoutePlanGroup, type RoutePlanStop } from "../../lib/store";
import { loadTodayRouteCompletionReadModel, type RouteCompletionSummary } from "./today-route-completion-read-model";

export type RouteOrderLinkStatus = "off" | "ready" | "partial" | "unavailable";
export type RouteOrderLine = { productName: string; quantity: number; specification?: string; unit: string };
export type RouteOrderFields = { completionHistory?: RouteCompletionSummary[]; deliveryDestination?: { address: string; addressDetail?: string; customerName: string; loadingPosition?: string; recipientPhone?: string }; orderIds?: string[]; orderLines?: RouteOrderLine[]; orderRevisions?: Record<string, number>; orderDeliveryDates?: Record<string, string> };
export type OrderLinkedRoutePlan = Omit<RoutePlan, "groups"> & {
  groups: Array<Omit<RoutePlanGroup, "stops"> & { stops: Array<RoutePlanStop & RouteOrderFields> }>;
};

export function projectOrderRefsOntoExistingRoute(routePlan: RoutePlan, orderRead: OrderRouteConsumerResult, includeUnassigned = false, linesByOrderId: ReadonlyMap<string, RouteOrderLine[]> = new Map()): OrderLinkedRoutePlan {
  const existingIds = new Set(routePlan.groups.flatMap((group) => group.stops.map((stop) => stop.id)));
  const unassigned = includeUnassigned ? Object.values(orderRead.orderRefsByCustomerId)
    .filter((order) => !order.conflict && !existingIds.has(order.customerId))
    .map((order, index): RoutePlanStop & RouteOrderFields => ({
      id: order.customerId,
      name: order.destination.customerName,
      region: "배정 필요",
      score: 50,
      reasons: ["확인된 주문", "코스 배정 필요"],
      status: "assignment-required",
      expectedRevenue: 0,
      address: [order.destination.address, order.destination.addressDetail].filter(Boolean).join(" "),
      deliveryAddress: [order.destination.address, order.destination.addressDetail].filter(Boolean).join(" "),
      order: 10000 + index,
      orderIds: order.orderIds,
      orderLines: order.orderIds.flatMap((orderId) => linesByOrderId.get(orderId) || []),
      orderRevisions: order.orderRevisions,
      orderDeliveryDates: order.orderDeliveryDates,
    })) : [];
  const groups = routePlan.groups.map((group) => ({
    ...group,
    stops: group.stops.map((stop) => {
      const order = orderRead.orderRefsByCustomerId[stop.id];
      return order && !order.conflict
        ? { ...stop, deliveryDestination: order.destination, orderIds: order.orderIds, orderLines: order.orderIds.flatMap((orderId) => linesByOrderId.get(orderId) || []), orderRevisions: order.orderRevisions, orderDeliveryDates: order.orderDeliveryDates }
        : stop;
    })
  }));
  if (unassigned.length) groups.push({ region: "배정 필요", stops: unassigned, expectedRevenue: 0, totalDistanceKm: 0, totalDurationMinutes: 0 });
  return {
    ...routePlan,
    groups,
    totalStops: routePlan.totalStops + unassigned.length,
  };
}

export async function loadTodayRouteOrderProjection(
  companyId: string,
  routePlan: RoutePlan,
  date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date()),
  request = supabaseRequest,
  options: { includeUnassigned?: boolean } = {},
): Promise<{ routePlan: OrderLinkedRoutePlan; status: RouteOrderLinkStatus }> {
  if (!isFeatureEnabled("STAGE_D_ORDER_IDS", companyId)) return { routePlan, status: "off" };

  try {
    const rows = await request<StoreOrderDeliveryRow[]>(
      `store_orders?select=id,company_id,customer_id,delivery_date,revision,status,delivery_customer_name_snapshot,delivery_address_snapshot,delivery_address_detail_snapshot,delivery_recipient_phone_snapshot,delivery_loading_position_snapshot,store_order_lines(product_name,specification,sales_unit,quantity)&company_id=eq.${encodeURIComponent(companyId)}&delivery_date=lte.${date}&status=in.(received,in_delivery)&limit=1000`
    );
    const deliveryRead = toOrderDeliveryCandidates(rows);
    const orderRead = buildOrderRouteConsumer({
      candidates: deliveryRead.candidates,
      companyId,
      deliveryDate: date,
      existingCustomerIds: routePlan.groups.flatMap((group) => group.stops.map((stop) => stop.id)),
      includeOverdue: true,
    });
    const projected = projectOrderRefsOntoExistingRoute(routePlan, orderRead, options.includeUnassigned, new Map(rows.map((row) => [row.id, (row.store_order_lines || []).map((line) => ({ productName: line.product_name, quantity: Number(line.quantity), ...(line.specification ? { specification: line.specification } : {}), unit: line.sales_unit }))])));
    const completions = await loadTodayRouteCompletionReadModel(companyId, projected, date, request);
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
