import type { NextRequest } from "next/server";
import { getRequestAuthScope } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { canViewFirstOrderGuide } from "@/application/dashboard/first-order-access";
import { readFirstOrderProgress } from "@/application/dashboard/first-order";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { customerSession, companyId, ok } = await getRequestAuthScope(request);
  const headers = { "Cache-Control": "private, no-store" };
  if (!ok || !customerSession || !companyId || companyId !== customerSession.companyId ||
    request.nextUrl.searchParams.get("companyId") !== companyId ||
    !canViewFirstOrderGuide(customerSession) ||
    !isFeatureEnabled("PRICING", companyId) || !isFeatureEnabled("STORE_ORDERING", companyId)) {
    return Response.json({ message: "조회 권한이 없습니다." }, { status: 403, headers });
  }
  return Response.json(await readFirstOrderProgress(companyId), { headers });
}
