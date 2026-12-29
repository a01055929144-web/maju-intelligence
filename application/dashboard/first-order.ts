import type { OrderReadiness } from "../../domains/dashboard/first-order";
import { supabaseRequest } from "../../lib/store/00-core";

export async function readFirstOrderProgress(companyId: string): Promise<OrderReadiness> {
  const scope = `company_id=eq.${encodeURIComponent(companyId)}`;
  async function exists(table: string, filter: string): Promise<boolean | null> {
    try {
      const rows = await supabaseRequest<{ company_id: string }[]>(
        `${table}?${scope}&${filter}&limit=1`, { method: "GET", cache: "no-store" },
      );
      if (!Array.isArray(rows)) return null;
      if (rows.length === 0) return false;
      return rows[0]?.company_id === companyId ? true : null;
    } catch {
      return null;
    }
  }
  const [product, customer, territory, sheet, link, order] = await Promise.all([
    exists("product_catalog", "select=company_id"),
    exists("normalized_customers", "select=company_id&duplicate_of=is.null"),
    exists("delivery_territories", "select=company_id&is_active=eq.true"),
    exists("pricing_document_versions", `select=company_id,pricing_documents!inner(id)&pricing_documents.${scope}` +
      "&pricing_documents.kind=eq.sheet&pricing_documents.archived_at=is.null&published_at=not.is.null"),
    exists("storefront_links", `select=company_id&can_order=eq.true&revoked_at=is.null&expires_at=gt.${encodeURIComponent(new Date().toISOString())}`),
    exists("store_orders", "select=company_id&status=neq.cancelled"),
  ]);
  return { product, customer, territory, sheet, link, order };
}
