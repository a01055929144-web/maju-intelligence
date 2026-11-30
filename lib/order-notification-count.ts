import "server-only";
import { supabaseRequest } from "@/lib/store";

/** Same submitted/reconfirmation status as the order inbox, independent of historical notification rows. */
export async function pendingOrderCount(companyId: string) {
  const rows = await supabaseRequest<Array<{ id: string }>>(
    `store_orders?select=id&company_id=eq.${encodeURIComponent(companyId)}&status=eq.submitted&limit=100`,
  );
  return Math.min(rows.length, 100);
}
