import { NextRequest, NextResponse } from "next/server";
import { getCustomerOperationalName, getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { PriceSheetAssignError, assignPriceSheet, listAssignableSheets } from "@/lib/pricing/assign-price-sheet";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const json = (body: unknown, status = 200) => NextResponse.json(body, { headers: { "Cache-Control": "no-store" }, status });

/** 계약 단가를 정할 때와 같은 검사: 대표·관리자만. */
async function authorize(request: NextRequest, companyId?: string) {
  const scope = await getRequestAuthScope(request, companyId);
  if (!scope.ok) return { error: json({ message: "로그인이 필요합니다." }, 401) };
  if (!isFeatureEnabled("NEW_STORE_REVIEW_V2", scope.companyId)) return { error: json({ message: "사용할 수 없는 기능입니다." }, 404) };
  if (!scopeHasCapability(scope, "manage_sales") || (scope.customerSession && !canManagePriceSheets(scope.customerSession)))
    return { error: json({ message: "대표·관리자만 매장 단가표를 지정할 수 있습니다." }, 403) };
  return { scope };
}

export async function GET(request: NextRequest) {
  const auth = await authorize(request, request.nextUrl.searchParams.get("companyId") || undefined);
  if ("error" in auth) return auth.error;
  try { return json({ sheets: await listAssignableSheets(auth.scope.companyId) }); }
  catch (error) { console.error("assignable price sheets read failed", error); return json({ message: "단가표를 불러오지 못했습니다." }, 500); }
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as { companyId?: string; customerId?: string; documentId?: string } | null;
  const auth = await authorize(request, body?.companyId);
  if ("error" in auth) return auth.error;
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ message: "같은 화면에서 다시 시도해 주세요." }, 403);
  if (!uuid.test(body?.customerId || "") || !uuid.test(body?.documentId || "")) return json({ message: "매장과 단가표를 다시 골라 주세요." }, 400);
  const userId = auth.scope.customerSession?.userId;
  try {
    return json(await assignPriceSheet(auth.scope.companyId, body!.customerId!, body!.documentId!,
      { userId: userId && uuid.test(userId) ? userId : null, name: getCustomerOperationalName(auth.scope.customerSession) || "운영자" }));
  } catch (error) {
    if (error instanceof PriceSheetAssignError) return json({ message: error.message }, error.status);
    console.error("price sheet assign failed", error);
    return json({ message: "잠시 후 다시 시도해 주세요." }, 500);
  }
}
