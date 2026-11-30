import { NextRequest, NextResponse } from "next/server";
import { deliveryImportMatchKey, deliveryImportRowKey, matchDeliveryImportRow, toImportedDeliveryRow, type DeliveryImportRow } from "@/domains/route/delivery-import";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";

type CustomerRow = { id: string; customer_name: string; business_registration_number: string | null; normalized_key: string | null; phone: string | null; address: string | null };
type MemoryRow = { match_key: string; customer_id: string };

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as { rows?: DeliveryImportRow[] } | null;
  const scope = await getRequestAuthScope(request);
  if (!scope.ok) return NextResponse.json({ message: "로그인이 필요합니다." }, { status: 401 });
  if (!scopeHasCapability(scope, "manage_customers")) return NextResponse.json({ message: "배송 코스를 관리할 권한이 없습니다." }, { status: 403 });
  if (!isFeatureEnabled("DELIVERY_ROUTE_IMPORT", scope.companyId)) return NextResponse.json({ message: "준비 중인 기능입니다." }, { status: 404 });
  const rows = Array.isArray(body?.rows) ? body.rows.slice(0, 5000) : [];
  if (!rows.length) return NextResponse.json({ message: "확인할 행이 없습니다." }, { status: 400 });

  const [customerRows, memoryRows] = await Promise.all([
    supabaseRequest<CustomerRow[]>(`normalized_customers?select=id,customer_name,business_registration_number,normalized_key,phone,address&company_id=eq.${scope.companyId}&duplicate_of=is.null&limit=10000`),
    supabaseRequest<MemoryRow[]>(`delivery_route_import_match_memory?select=match_key,customer_id&company_id=eq.${scope.companyId}&limit=10000`).catch(() => [])
  ]);
  const customers = customerRows.map((row) => ({
    address: row.address || undefined,
    businessNumber: row.business_registration_number || undefined,
    customerCode: row.normalized_key || undefined,
    id: row.id,
    name: row.customer_name,
    phone: row.phone || undefined
  }));
  const memory = new Map(memoryRows.map((row) => [row.match_key, row.customer_id]));
  const items = rows.map((row, index) => {
    const match = matchDeliveryImportRow(row, customers, memory.get(deliveryImportMatchKey(row)));
    return {
      index: index + 1,
      rowKey: deliveryImportRowKey(row),
      row,
      ...match,
      routeRow: match.customer ? toImportedDeliveryRow(row, match.customer.id, row.deliveryDate || new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date())) : undefined
    };
  });
  return NextResponse.json({
    items,
    matched: items.filter((item) => item.status === "matched").length,
    needsReview: items.filter((item) => item.status === "needs_review").length
  });
}
