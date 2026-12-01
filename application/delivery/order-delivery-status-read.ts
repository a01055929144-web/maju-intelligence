import { supabaseRequest } from "../../lib/store";

type Request = <T>(path: string, init?: RequestInit) => Promise<T>;

export type DeliveryStatusOrder = { customerId: string; deliveryDate: string; id: string; revision: number };
export type OrderDeliveryStatus = {
  attachmentCount: number;
  completedAt: string;
  completionEventId: string;
  confirmedVehicle?: string;
  noteId: string;
  orderRevision: number;
};

export async function readOrderDeliveryStatuses(companyId: string, orders: DeliveryStatusOrder[], request: Request = supabaseRequest, options: { withVehicle?: boolean } = {}) {
  const withVehicle = options.withVehicle !== false;
  const byOrderId = new Map<string, OrderDeliveryStatus>();
  if (!orders.length) return byOrderId;

  const company = encodeURIComponent(companyId);
  const orderById = new Map(orders.map((order) => [order.id, order]));
  const relations = await request<Array<{ completed_revision: number; completion_event_id: string; order_id: string }>>(
    `store_order_delivery_completion_orders_09?select=completion_event_id,order_id,completed_revision&company_id=eq.${company}&order_id=in.(${orders.map((order) => order.id).join(",")})&limit=1000`
  );
  const eventIds = Array.from(new Set(relations.map((row) => row.completion_event_id))).sort();
  if (!eventIds.length) return byOrderId;

  const customerIds = Array.from(new Set(orders.map((order) => order.customerId))).sort();
  const dates = Array.from(new Set(orders.map((order) => order.deliveryDate))).sort();
  const [events, attachments, customers, confirmations] = await Promise.all([
    request<Array<{ completed_at: string; completion_event_id: string; customer_id: string; note_id: string }>>(
      `store_order_delivery_completions_09?select=completion_event_id,customer_id,completed_at,note_id&company_id=eq.${company}&completion_event_id=in.(${eventIds.join(",")})&limit=1000`
    ),
    request<Array<{ attachment_id: string; completion_event_id: string; customer_id: string }>>(
      `store_order_delivery_completion_attachments_09?select=completion_event_id,customer_id,attachment_id&company_id=eq.${company}&completion_event_id=in.(${eventIds.join(",")})&limit=1000`
    ),
    !withVehicle ? Promise.resolve([] as Array<{ delivery_vehicle: string | null; id: string }>) : request<Array<{ delivery_vehicle: string | null; id: string }>>(
      `normalized_customers?select=id,delivery_vehicle&company_id=eq.${company}&id=in.(${customerIds.join(",")})&limit=1000`
    ),
    !withVehicle ? Promise.resolve([] as Array<readonly [string, Array<{ customer_ids: unknown }>]>) : Promise.all(dates.map((date) => request<Array<{ customer_ids: unknown }>>(
      `route_plan_confirmations?select=customer_ids&company_id=eq.${company}&route_date=eq.${encodeURIComponent(date)}`
    ).then((rows) => [date, rows] as const)))
  ]);

  const eventById = new Map(events.map((event) => [event.completion_event_id, event]));
  const attachmentCount = new Map<string, number>();
  for (const attachment of attachments) attachmentCount.set(attachment.completion_event_id, (attachmentCount.get(attachment.completion_event_id) || 0) + 1);
  const vehicleByCustomer = new Map(customers.map((customer) => [customer.id, customer.delivery_vehicle?.trim() || undefined]));
  const confirmedCustomersByDate = new Map(confirmations.map(([date, rows]) => [date, new Set(rows.flatMap((row) => Array.isArray(row.customer_ids) ? row.customer_ids as string[] : []))]));

  for (const relation of relations) {
    const order = orderById.get(relation.order_id);
    const event = eventById.get(relation.completion_event_id);
    const count = attachmentCount.get(relation.completion_event_id) || 0;
    if (!order || !event || relation.completed_revision !== order.revision || event.customer_id !== order.customerId || !event.note_id || !count || Number.isNaN(Date.parse(event.completed_at))) throw new Error("completion scope mismatch");
    if (attachments.some((attachment) => attachment.completion_event_id === event.completion_event_id && attachment.customer_id !== order.customerId)) throw new Error("completion proof mismatch");
    const confirmedVehicle = confirmedCustomersByDate.get(order.deliveryDate)?.has(order.customerId) ? vehicleByCustomer.get(order.customerId) : undefined;
    byOrderId.set(order.id, { attachmentCount: count, completedAt: event.completed_at, completionEventId: event.completion_event_id, ...(confirmedVehicle ? { confirmedVehicle } : {}), noteId: event.note_id, orderRevision: relation.completed_revision });
  }
  return byOrderId;
}
