import "server-only";
import { supabaseRequest } from "@/lib/store";
import type { CompanyNotification } from "@/lib/notification-list";

/** New-order badge/list share the company notification inbox as their only source. */
export async function pendingOrderSummary(companyId: string, includeOrders = false) {
  const company = encodeURIComponent(companyId);
  const rows = await supabaseRequest<Array<{ id: string; customer_id: string | null; created_at: string; read_at: string | null; processed_at: string | null }>>(
    `company_notifications?select=${includeOrders ? "id,customer_id,created_at,read_at,processed_at" : "id"}&company_id=eq.${company}` +
    `&notification_type=eq.new_order&processed_at=is.null${includeOrders ? "&order=created_at.desc,id.desc" : ""}&limit=100`,
  );
  const count = Math.min(rows.length, 100);
  if (!includeOrders) return { count };
  const recent = rows.slice(0, 5);
  const ids = Array.from(new Set(recent.map(row => row.customer_id).filter((id): id is string => Boolean(id))));
  const customers = ids.length ? await supabaseRequest<Array<{ id: string; customer_name: string }>>(
    `normalized_customers?company_id=eq.${company}&id=in.(${ids.map(encodeURIComponent).join(",")})&select=id,customer_name`,
  ) : [];
  const names = new Map(customers.map(customer => [customer.id, customer.customer_name]));
  const orders: CompanyNotification[] = recent.map(row => ({ id: row.id, notificationType: "new_order",
    subject: (row.customer_id && names.get(row.customer_id)) || "매장", createdAt: row.created_at,
    readAt: row.read_at, processedAt: row.processed_at }));
  return { count, orders };
}
