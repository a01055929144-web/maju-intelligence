import { isFeatureEnabled } from "../../lib/feature-flags";
import { supabaseRequest, type RoutePlan } from "../../lib/store";
import { readOrderDeliveryStatuses } from "../delivery/order-delivery-status-read";

type Request = <T>(path: string, init?: RequestInit) => Promise<T>;

type DeliveredOrderRow = { customer_id: string; delivery_date: string; id: string; revision: number };
export type RouteCompletionSummary = {
  attachmentCount: number;
  completedAt: string;
  completionEventId: string;
  noteId: string;
  orderIds: string[];
  orderRevisions: Record<string, number>;
};

export type RouteCompletionRead = {
  byCustomerId: Record<string, RouteCompletionSummary[]>;
  status: "off" | "ready" | "unavailable";
};

export async function loadTodayRouteCompletionReadModel(
  companyId: string,
  routePlan: RoutePlan,
  deliveryDate: string,
  request: Request = supabaseRequest
): Promise<RouteCompletionRead> {
  if (!isFeatureEnabled("STAGE_D_ORDER_IDS", companyId)) return { byCustomerId: {}, status: "off" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate)) return { byCustomerId: {}, status: "unavailable" };

  try {
    const company = encodeURIComponent(companyId);
    const date = encodeURIComponent(deliveryDate);
    const orders = await request<DeliveredOrderRow[]>(
      `store_orders?select=id,customer_id,delivery_date,revision&company_id=eq.${company}&delivery_date=eq.${date}&status=eq.delivered&limit=1000`
    );
    if (!orders.length) return { byCustomerId: {}, status: "ready" };

    const visibleCustomerIds = new Set(routePlan.groups.flatMap((group) => group.stops.map((stop) => stop.id)));
    const statuses = await readOrderDeliveryStatuses(companyId, orders.map((order) => ({ customerId: order.customer_id, deliveryDate: order.delivery_date, id: order.id, revision: order.revision })), request, { withVehicle: false });
    const byCustomerId: RouteCompletionRead["byCustomerId"] = {};
    const eventSummaries = new Map<string, RouteCompletionSummary>();
    for (const order of orders) {
      const status = statuses.get(order.id);
      if (!status || !visibleCustomerIds.has(order.customer_id)) continue;
      const previous = eventSummaries.get(status.completionEventId);
      const summary: RouteCompletionSummary = {
        attachmentCount: status.attachmentCount,
        completedAt: status.completedAt,
        completionEventId: status.completionEventId,
        noteId: status.noteId,
        orderIds: [...(previous?.orderIds || []), order.id].sort(),
        orderRevisions: { ...(previous?.orderRevisions || {}), [order.id]: status.orderRevision }
      };
      eventSummaries.set(status.completionEventId, summary);
    }
    for (const summary of Array.from(eventSummaries.values())) {
      const customerId = orders.find((order) => summary.orderIds.includes(order.id))!.customer_id;
      byCustomerId[customerId] = [...(byCustomerId[customerId] || []), summary];
    }

    Object.values(byCustomerId).forEach((items) => items.sort((left, right) => left.completedAt.localeCompare(right.completedAt)));
    return { byCustomerId, status: "ready" };
  } catch {
    return { byCustomerId: {}, status: "unavailable" };
  }
}
