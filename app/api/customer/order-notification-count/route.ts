import { NextResponse } from "next/server";
import { getCustomerSession } from "@/lib/auth";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { priceSheetsEnabled } from "@/lib/pricing/feature";
import { storeOrderingEnabled } from "@/lib/pricing/store-order-feature";
import { pendingOrderCount } from "@/lib/order-notification-count";

const headers = { "Cache-Control": "no-store" };

/** Inbox status is authoritative even when an old notification was already processed before reopening. */
export async function GET() {
  const session = await getCustomerSession();
  if (!session?.userId) return NextResponse.json({ message: "로그인을 확인해 주세요." }, { status: 401, headers });
  if (!canManagePriceSheets(session) && session.workspaceRole !== "sales")
    return NextResponse.json({ message: "주문을 볼 권한이 없습니다." }, { status: 403, headers });
  if (!priceSheetsEnabled() || !storeOrderingEnabled() || !isFeatureEnabled("PRICING", session.companyId)
    || !isFeatureEnabled("STORE_ORDERING", session.companyId))
    return NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404, headers });
  try {
    return NextResponse.json({ count: await pendingOrderCount(session.companyId),
      liveUpdates: isFeatureEnabled("ORDER_LIVE_UPDATES", session.companyId) }, { headers });
  } catch {
    return NextResponse.json({ message: "새 주문 알림을 불러오지 못했습니다." }, { status: 503, headers });
  }
}
