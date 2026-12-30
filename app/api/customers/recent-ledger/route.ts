import { NextRequest, NextResponse } from "next/server";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { kstToday } from "@/domains/shared/kst-date";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { ledgerPrintEnabled } from "@/lib/partner-ledger-print";

export async function GET(request: NextRequest) {
  const scope = await getRequestAuthScope(request);
  if (!scope.ok || !scope.companyId || !ledgerPrintEnabled(scope.companyId)) return NextResponse.json({}, { status: 404 });
  if (!gateByPermission(scope.customerSession, "vouchers_money", scopeHasCapability(scope, "manage_sales"), process.env.ROLE_PERMISSIONS_ENABLED === "true")) {
    return NextResponse.json({}, { status: 403 });
  }
  const partnerId = request.nextUrl.searchParams.get("customerId");
  if (!partnerId) return NextResponse.json({}, { status: 400 });
  const dateTo = kstToday();
  const params = new URLSearchParams({
    companyId: scope.companyId, partnerType: "customer", partnerId,
    dateFrom: dateTo.slice(0, 7) + "-01", dateTo,
  });
  return NextResponse.json({ href: `/operations/documents/ledger/print?${params}` }, { headers: { "Cache-Control": "private, no-store" } });
}
