import { NextResponse } from "next/server";
import { getCustomerSession } from "@/lib/auth";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { priceSheetsEnabled } from "@/lib/pricing/feature";
import { storeOrderingEnabled } from "@/lib/pricing/store-order-feature";
import { pendingOrderSummary } from "@/lib/order-notification-count";
import { createHash } from "crypto";
import { supabaseRequest } from "@/lib/store";
import { orderPushEnabled, orderPushStaffScope } from "@/lib/order-push";

const headers = { "Cache-Control": "no-store" };

/** Inbox status is authoritative even when an old notification was already processed before reopening. */
export async function GET(request: Request) {
  const session = await getCustomerSession();
  if (!session?.userId) return NextResponse.json({ message: "로그인을 확인해 주세요." }, { status: 401, headers });
  const legacyAllowed = canManagePriceSheets(session) || session.workspaceRole === "sales";
  const canViewOrders = gateByPermission(session, "orders_fulfillment", legacyAllowed, process.env.ROLE_PERMISSIONS_ENABLED === "true");
  const params = new URL(request.url).searchParams;
  const staffScope = orderPushStaffScope(session);
  const includeOrders = params.get("includeOrders") === "1";
  const badgeOnly = params.get("badge") === "1";
  if ((!canViewOrders && (!staffScope || includeOrders)) || ((badgeOnly || orderPushEnabled(session.companyId)) && !staffScope))
    return NextResponse.json({ message: "주문을 볼 권한이 없습니다." }, { status: 403, headers });
  if (!priceSheetsEnabled() || !storeOrderingEnabled() || !isFeatureEnabled("PRICING", session.companyId)
    || !isFeatureEnabled("STORE_ORDERING", session.companyId))
    return NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404, headers });
  try {
    if (!canViewOrders || badgeOnly) {
      const { count, hasNewOrders } = await pendingOrderSummary(session.companyId);
      return NextResponse.json({ count, hasNewOrders }, { headers });
    }
    const liveUpdates = isFeatureEnabled("ORDER_LIVE_UPDATES", session.companyId);
    // CX-157 event identity survives processing/count saturation. Count-only clients receive no IDs.
    const events = liveUpdates && isFeatureEnabled("STORE_ONE_ORDER_PER_DAY", session.companyId)
      ? await supabaseRequest<Array<{ id: string }>>(`store_order_change_events?select=id&company_id=eq.${encodeURIComponent(session.companyId)}&kind=in.(created,reopened)&order=created_at.desc,id.desc&limit=1`) : [];
    const summary = await pendingOrderSummary(session.companyId, includeOrders);
    return NextResponse.json({ ...summary, liveUpdates,
      ...(events[0] ? { eventKey: createHash("sha256").update(events[0].id).digest("hex") } : {}) }, { headers });
  } catch {
    return NextResponse.json({ message: "새 주문 알림을 불러오지 못했습니다." }, { status: 503, headers });
  }
}
