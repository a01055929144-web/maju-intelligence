import type { OrderReadiness } from "../../domains/dashboard/first-order";
import { companySalesLinkEnabled } from "../../lib/pricing/company-sales-link";
import { publicDocumentSignupEnabled } from "../../lib/pricing/public-document-order-feature";
import { priceSheetsEnabled } from "../../lib/pricing/feature";
import { getSupabaseConfig, supabaseRequest } from "../../lib/store/00-core";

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
  // 링크에 연결된 게시본을 기준으로 검사한다. 거래처를 지정하지 않은 공용 단가표도 발급할 수 있다.
  async function hasOrderLink(): Promise<boolean | null> {
    const now = encodeURIComponent(new Date().toISOString());
    const query = `storefront_links?${scope}&select=company_id,customer_id,pricing_document_versions!inner(company_id,recipient:content->>customerId,pricing_documents!inner(id))` +
      `&can_order=eq.true&revoked_at=is.null&expires_at=gt.${now}&pricing_document_versions.${scope}` +
      `&pricing_document_versions.published_at=not.is.null&pricing_document_versions.pricing_documents.${scope}` +
      "&pricing_document_versions.pricing_documents.kind=eq.sheet&pricing_document_versions.pricing_documents.archived_at=is.null";
    type LinkRow = { company_id: string; customer_id: string; pricing_document_versions: { company_id: string; recipient: string | null } };
    try {
      for (let offset = 0; ; offset += 50) {
        const links = await supabaseRequest<LinkRow[]>(`${query}&order=id.asc&offset=${offset}&limit=50`, { method: "GET", cache: "no-store" });
        for (const row of links) {
          const version = row.pricing_document_versions;
          if (row.company_id !== companyId || version?.company_id !== companyId || !row.customer_id) return null;
          if (version.recipient === null || version.recipient === row.customer_id) return true;
        }
        if (links.length < 50) return false;
      }
    } catch {
      return null;
    }
  }

  async function firstOrderId(): Promise<string | false | null> {
    try {
      const rows = await supabaseRequest<{ company_id: string; id: string }[]>(
        `store_orders?${scope}&select=company_id,id&status=neq.cancelled&order=submitted_at.asc,id.asc&limit=1`,
        { method: "GET", cache: "no-store" },
      );
      if (!Array.isArray(rows)) return null;
      if (rows.length === 0) return false;
      const row = rows[0];
      if (row?.company_id !== companyId || typeof row.id !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(row.id)) return null;
      return row.id;
    } catch {
      return null;
    }
  }

  const [product, customer, territory, sheet, link, firstId] = await Promise.all([
    exists("product_catalog", "select=company_id"),
    exists("normalized_customers", "select=company_id&duplicate_of=is.null"),
    exists("delivery_territories", "select=company_id&is_active=eq.true"),
    exists("pricing_document_versions", `select=company_id,pricing_documents!inner(id)&pricing_documents.${scope}` +
      "&pricing_documents.kind=eq.sheet&pricing_documents.archived_at=is.null&published_at=not.is.null"),
    hasOrderLink(),
    firstOrderId(),
  ]);
  const setup: Omit<OrderReadiness, "order"> = { product, customer, territory, sheet, link };
  // 회사 영업 링크는 최초 방문 시 기본 게시본으로 연결된다. 홈 조회 중에는 링크를 생성하지 않는다.
  if (sheet && link === false && firstId === false && companySalesLinkEnabled(companyId)) {
    setup.link = publicDocumentSignupEnabled(companyId);
    setup.companySalesLink = setup.link ? "ready" : "blocked";
  }
  if (product && firstId === false && priceSheetsEnabled()) {
    setup.unpricedCount = await countUnpricedProducts(scope);
  }
  return typeof firstId === "string" ? { ...setup, order: true, firstOrderId: firstId } : { ...setup, order: firstId };
}

async function countUnpricedProducts(scope: string): Promise<number | null> {
  try {
    const config = getSupabaseConfig();
    if (!config) return null;
    const response = await fetch(
      `${config.url}/rest/v1/pricing_p0_effective?${scope}&select=product_id&active=eq.true&cost=gt.0&price=eq.0`,
      {
        method: "HEAD", cache: "no-store",
        headers: {
          apikey: config.serviceRoleKey,
          Authorization: `Bearer ${config.serviceRoleKey}`,
          Prefer: "count=exact",
        },
      },
    );
    const count = response.headers.get("content-range")?.split("/")[1];
    return response.ok && count && /^\d+$/.test(count) ? Number(count) : null;
  } catch {
    return null;
  }
}
