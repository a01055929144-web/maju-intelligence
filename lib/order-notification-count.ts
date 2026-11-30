import "server-only";
import { supabaseRequest } from "@/lib/store";
import type { CompanyNotification } from "@/lib/notification-list";

/** Same submitted/reconfirmation status as the order inbox, independent of historical notification rows. */
export async function pendingOrderSummary(companyId: string, includeOrders = false) {
  const company = encodeURIComponent(companyId);
  const rows = await supabaseRequest<Array<{ id: string; customer_id: string; submitted_at: string; updated_at: string }>>(
    `store_orders?select=${includeOrders ? "id,customer_id,submitted_at,updated_at" : "id"}&company_id=eq.${company}&status=eq.submitted${includeOrders ? "&order=updated_at.desc,id.desc" : ""}&limit=100`,
  );
  const count = Math.min(rows.length, 100);
  if (!includeOrders) return { count };
  const recent = rows.slice(0, 5);
  const ids = Array.from(new Set(recent.map(row => row.customer_id)));
  const customers = ids.length ? await supabaseRequest<Array<{ id: string; customer_name: string }>>(
    `normalized_customers?company_id=eq.${company}&id=in.(${ids.map(encodeURIComponent).join(",")})&select=id,customer_name`,
  ) : [];
  const names = new Map(customers.map(customer => [customer.id, customer.customer_name]));
  const orders: CompanyNotification[] = recent.map(row => ({ id: row.id, notificationType: "new_order",
    subject: names.get(row.customer_id) || "매장", createdAt: row.updated_at || row.submitted_at }));
  return { count, orders };
}
