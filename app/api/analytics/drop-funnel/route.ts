import { NextRequest, NextResponse } from "next/server";
import { isIsoDate } from "@/domains/shared/kst-date";
import { dropFunnelEnabled, readLeadDropFunnel, readRegionalLeadDropFunnel } from "@/application/analytics/drop-funnel-read";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { isProductionStoreConfigured } from "@/lib/store";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const DAY_MS = 86_400_000;

export async function GET(request: NextRequest) {
  const scope = await getRequestAuthScope(request);
  if (!scope.ok || !scope.companyId) return NextResponse.json({ message: "로그인이 필요합니다." }, { status: 401, headers });
  if (!scopeHasCapability(scope, "manage_sales")) return NextResponse.json({ message: "권한이 없습니다." }, { status: 403, headers });
  if (!dropFunnelEnabled(scope.companyId)) return NextResponse.json({ message: "준비 중인 기능입니다." }, { status: 404, headers });

  const fromValues = request.nextUrl.searchParams.getAll("from");
  const toValues = request.nextUrl.searchParams.getAll("to");
  const from = fromValues[0] ?? "", to = toValues[0] ?? "";
  if (fromValues.length !== 1 || toValues.length !== 1 || !isIsoDate(from) || !isIsoDate(to) ||
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS > 91 || from > to)
    return NextResponse.json({ message: "조회 기간은 최대 92일로 입력해 주세요." }, { status: 400, headers });
  const groupValues = request.nextUrl.searchParams.getAll("groupBy");
  if (groupValues.length > 1 || (groupValues.length === 1 && groupValues[0] !== "region"))
    return NextResponse.json({ message: "지원하지 않는 집계 기준입니다." }, { status: 400, headers });
  if (!isProductionStoreConfigured()) return NextResponse.json({ message: "반응 집계를 불러오지 못했습니다." }, { status: 503, headers });

  try {
    const funnel = groupValues.length === 1
      ? await readRegionalLeadDropFunnel(scope.companyId, { from, to })
      : await readLeadDropFunnel(scope.companyId, { from, to });
    return NextResponse.json({ period: { from, to }, ...funnel }, { headers });
  } catch {
    return NextResponse.json({ message: "반응 집계를 불러오지 못했습니다." }, { status: 503, headers });
  }
}
