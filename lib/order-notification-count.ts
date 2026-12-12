import "server-only";
import { supabaseRequest } from "@/lib/store";
import type { CompanyNotification } from "@/lib/notification-list";

/** Dedicated opt-in and exact company scope; no global rollout. */
export function storeOrderHistoryV2Enabled(companyId: string) {
  return Boolean(companyId) && process.env.STORE_ORDER_HISTORY_V2_ENABLED === "true"
    && (process.env.FEATURE_STORE_ORDER_HISTORY_V2_COMPANY_IDS || "").split(",").some(id => id.trim() === companyId);
}

/** New-order badge/list share the company notification inbox as their only source. */
export async function pendingOrderSummary(companyId: string, includeOrders = false) {
  const company = encodeURIComponent(companyId);
  const historyV2 = storeOrderHistoryV2Enabled(companyId);
  const rows = await supabaseRequest<Array<{ id: string; notification_type: string; customer_id: string | null; created_at: string; read_at: string | null; processed_at: string | null }>>(
    `company_notifications?select=${includeOrders ? "id,notification_type,customer_id,created_at,read_at,processed_at" : "id,notification_type"}&company_id=eq.${company}` +
    `&notification_type=${historyV2 ? "in.(new_order,order_changed)" : "eq.new_order"}&processed_at=is.null${includeOrders ? "&order=created_at.desc,id.desc" : ""}&limit=100`,
  );
  const count = Math.min(rows.length, 100);
  const notificationKinds = {
    hasNewOrders: rows.some(row => row.notification_type === "new_order"),
    hasOrderChanges: rows.some(row => row.notification_type === "order_changed"),
  };
  if (!includeOrders) return { count, historyV2, ...notificationKinds };
  const recent = rows.slice(0, 5);
  const ids = Array.from(new Set(recent.map(row => row.customer_id).filter((id): id is string => Boolean(id))));
  const customers = ids.length ? await supabaseRequest<Array<{ id: string; customer_name: string }>>(
    `normalized_customers?company_id=eq.${company}&id=in.(${ids.map(encodeURIComponent).join(",")})&select=id,customer_name`,
  ) : [];
  const names = new Map(customers.map(customer => [customer.id, customer.customer_name]));
  const orders: CompanyNotification[] = recent.map(row => ({ id: row.id, notificationType: row.notification_type,
    subject: (row.customer_id && names.get(row.customer_id)) || "매장", createdAt: row.created_at,
    readAt: row.read_at, processedAt: row.processed_at }));
  return { count, orders, historyV2, ...notificationKinds };
}
