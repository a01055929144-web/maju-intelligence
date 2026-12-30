import { NextRequest } from "next/server";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { isIsoDate } from "@/domains/shared/kst-date";
import { periodStatementsEnabled, readPeriodStatements } from "@/lib/partner-ledger-period-statements";
import { readStoreCatalogPriceVisible } from "@/lib/pricing/catalog-price-visibility-feature";
import { getStoreMemberContext } from "@/lib/store/07-store-member-context";
import { supabaseRequest } from "@/lib/store";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const headers = { "Cache-Control": "private, no-store" };
const unavailable = () => new Response("명세서를 조회할 수 없습니다.", { status: 404, headers });

function cell(value: string | number | null) {
  if (typeof value === "number") return String(value);
  const text = (value ?? "").replace(/[\r\n\t]/g, " ").replace(/"/g, '""');
  return `"${/^\s*[=+@-]/.test(text) ? "'" : ""}${text}"`;
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const companyId = query.get("companyId") ?? "";
  const storeAccountId = query.get("storeAccountId") ?? "";
  const from = query.get("from") ?? "";
  const to = query.get("to") ?? "";
  if (!uuid.test(companyId) || !uuid.test(storeAccountId)
    || !isFeatureEnabled("STORE_HOME_V2", companyId) || !isFeatureEnabled("STORE_ORDER_HISTORY", companyId)
    || !periodStatementsEnabled(companyId)) return unavailable();
  if (!isIsoDate(from) || !isIsoDate(to) || from > to || from < "0001-01-01" ||
    Date.parse(to) - Date.parse(from) > 365 * 86400000) {
    return new Response("조회 기간은 최대 366일입니다.", { status: 400, headers });
  }
  try {
    const member = await getStoreMemberContext({ companyId, storeAccountId });
    if (!member || (member.role !== "owner" && member.role !== "manager")) return unavailable();
    const stores = await supabaseRequest<{ customer_id: string }[]>(
      `store_accounts?select=customer_id&company_id=eq.${companyId}&id=eq.${storeAccountId}&status=eq.active&business_status=in.(active,registration_pending)&limit=1`,
    );
    const customerId = stores[0]?.customer_id;
    if (!customerId || !uuid.test(customerId) || !(await readStoreCatalogPriceVisible(companyId, customerId))) return unavailable();
    const documents = await readPeriodStatements(companyId, customerId, from, to);
    if (!documents.length) return new Response("선택한 기간에 확정된 매출·반품 전표가 없습니다.", { status: 404, headers });
    const rows = [["전표일", "전표번호", "구분", "품목", "규격", "수량", "단위", "단가", "공급가", "세액", "합계"].join(",")];
    for (const doc of documents) {
      for (const line of doc.lines) {
        rows.push([doc.document_date, doc.document_number, doc.document_type === "sale" ? "매출" : "반품",
          line.product_name_snapshot, line.specification_snapshot, line.quantity, line.unit_snapshot,
          line.unit_price, line.supply_amount, line.tax_amount, line.total_amount].map(cell).join(","));
      }
    }
    return new Response("\uFEFF" + rows.join("\r\n"), { headers: {
      ...headers, "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="statement-${from}-${to}.csv"`,
    } });
  } catch {
    return new Response("명세서를 불러오지 못했습니다.", { status: 500, headers });
  }
}
