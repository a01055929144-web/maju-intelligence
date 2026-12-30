import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { priceSheetsEnabled } from "@/lib/pricing/feature";
import { validSupplierMatchCommand } from "@/domains/purchasing/supplier-match";
import { MatchConflict, reviewSupplierMatch, searchSupplierMasters } from "@/lib/purchasing/supplier-match";

export const dynamic = "force-dynamic";

async function authorize(request: NextRequest) {
  const scope = await getRequestAuthScope(request, request.nextUrl.searchParams.get("companyId") || undefined);
  if (!scope.ok || !scope.companyId) return NextResponse.json({ message: "로그인이 필요합니다." }, { status: 401 });
  if (!priceSheetsEnabled() || !isFeatureEnabled("PRICING", scope.companyId))
    return NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404 });
  if (!scopeHasCapability(scope, "manage_sales") || (scope.customerSession && !canManagePriceSheets(scope.customerSession)))
    return NextResponse.json({ message: "상품 연결 관리 권한이 필요합니다." }, { status: 403 });
  return scope.companyId;
}

export async function GET(request: NextRequest) {
  const company = await authorize(request);
  if (typeof company !== "string") return company;
  try {
    return NextResponse.json({ products: await searchSupplierMasters(company, request.nextUrl.searchParams.get("q") || "") },
      { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ message: "마스터 상품을 조회하지 못했습니다." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const company = await authorize(request);
  if (typeof company !== "string") return company;
  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  if (!validSupplierMatchCommand(id, body)) return NextResponse.json({ message: "상품과 작업을 확인해 주세요." }, { status: 400 });
  try {
    await reviewSupplierMatch(company, id, body);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof MatchConflict) return NextResponse.json({ message: e.message }, { status: 409 });
    return NextResponse.json({ message: "연결 상태를 다시 확인해 주세요. 다른 작업자가 먼저 변경했을 수 있습니다." }, { status: 500 });
  }
}
