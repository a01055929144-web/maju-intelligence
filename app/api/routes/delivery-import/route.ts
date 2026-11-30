import { NextRequest, NextResponse } from "next/server";
import { deliveryImportMatchKey, deliveryImportRowKey, matchDeliveryImportRow, toImportedDeliveryRow, type DeliveryImportRow } from "@/domains/route/delivery-import";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";

type CustomerRow = { id: string; customer_name: string; business_registration_number: string | null; normalized_key: string | null; phone: string | null; address: string | null };
type MemoryRow = { match_key: string; customer_id: string };

async function authorize(request: NextRequest) {
  const scope = await getRequestAuthScope(request);
  if (!scope.ok) return { error: NextResponse.json({ message: "로그인이 필요합니다." }, { status: 401 }) } as const;
  if (!scopeHasCapability(scope, "manage_customers")) return { error: NextResponse.json({ message: "배송 코스를 관리할 권한이 없습니다." }, { status: 403 }) } as const;
  if (!isFeatureEnabled("DELIVERY_ROUTE_IMPORT", scope.companyId)) return { error: NextResponse.json({ message: "준비 중인 기능입니다." }, { status: 404 }) } as const;
  return { scope } as const;
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as { rows?: DeliveryImportRow[] } | null;
  const auth = await authorize(request);
  if ("error" in auth) return auth.error;
  const { scope } = auth;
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

export async function PATCH(request: NextRequest) {
  const body = await request.json().catch(() => null) as { customerId?: string; matchKey?: string } | null;
  const auth = await authorize(request);
  if ("error" in auth) return auth.error;
  const customerId = String(body?.customerId || "");
  const matchKey = String(body?.matchKey || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(customerId) || !matchKey || matchKey.length > 500) return NextResponse.json({ message: "선택할 매장과 행 키를 확인해 주세요." }, { status: 400 });
  const { scope } = auth;
  const customers = await supabaseRequest<Array<{ id: string }>>(`normalized_customers?select=id&id=eq.${customerId}&company_id=eq.${scope.companyId}&duplicate_of=is.null&limit=1`);
  if (!customers.length) return NextResponse.json({ message: "이 회사의 매장을 찾을 수 없습니다." }, { status: 404 });
  await supabaseRequest("delivery_route_import_match_memory?on_conflict=company_id,match_key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ company_id: scope.companyId, customer_id: customerId, match_key: matchKey, updated_at: new Date().toISOString() })
  });
  return NextResponse.json({ customerId, matchKey, saved: true });
}
