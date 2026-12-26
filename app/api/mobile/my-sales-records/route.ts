import { NextRequest, NextResponse } from "next/server";
import { buildMySalesRecords } from "@/domains/lead/my-sales-records";
import { getCustomerOperationalName, getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { listSalesContactLedger } from "@/lib/store";

export const dynamic = "force-dynamic";

// 12/26: 모바일 [기록] 탭 — 로그인한 직원 본인이 남긴 연락·방문 기록(최근 7일)과 다시 연락할 곳.
export async function GET(request: NextRequest) {
  const scope = await getRequestAuthScope(request);
  if (!scope.ok || !scope.companyId) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  if (!scopeHasCapability(scope, "manage_sales")) return NextResponse.json({ message: "영업 기록을 볼 권한이 없습니다." }, { status: 403 });
  const actorName = scope.customerSession ? getCustomerOperationalName(scope.customerSession) : "";
  if (!actorName) return NextResponse.json({ recent: [], upcoming: [], todayCount: 0, weekCount: 0 });
  const ledger = await listSalesContactLedger(scope.companyId, 500);
  return NextResponse.json(buildMySalesRecords(ledger, actorName));
}
