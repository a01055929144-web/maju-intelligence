import { NextResponse } from "next/server";
import { getCustomerSession } from "@/lib/auth";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { orderQuantityStepperEnabled } from "@/lib/order-quantity-stepper-feature";

const headers = { "Cache-Control": "no-store" };
export async function GET() {
  const session = await getCustomerSession();
  if (!session?.userId) return NextResponse.json({ message: "로그인을 확인해 주세요." }, { status: 401, headers });
  if (!canManagePriceSheets(session)) return NextResponse.json({ message: "주문을 바꿀 권한이 없습니다." }, { status: 403, headers });
  return NextResponse.json({ enabled: isFeatureEnabled("PRICING", session.companyId) && isFeatureEnabled("STORE_ORDERING", session.companyId)
    && orderQuantityStepperEnabled(session.companyId) }, { headers });
}
