import { NextRequest, NextResponse } from "next/server";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { readReceivables, receivablesEnabled } from "@/lib/partner-ledger-receivables";

export async function GET(request: NextRequest) {
  const scope = await getRequestAuthScope(request);
  if (!scope.ok || !scope.companyId) return NextResponse.json({}, { status: 401 });
  if (!gateByPermission(scope.customerSession, "vouchers_money", scopeHasCapability(scope, "manage_sales"), process.env.ROLE_PERMISSIONS_ENABLED === "true")) {
    return NextResponse.json({}, { status: 403 });
  }
  if (!receivablesEnabled(scope.companyId)) return NextResponse.json({}, { status: 404 });
  const id = request.nextUrl.searchParams.get("customerId");
  if (!id) return NextResponse.json({}, { status: 400 });
  try {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
    const rows = await readReceivables(scope.companyId, today, today);
    const item = rows.find(row => row.id === id);
    return NextResponse.json({ balance: item?.balance ?? null, last: item?.last ?? null }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({}, { status: 503 });
  }
}
