import { NextResponse } from "next/server";
import { getCustomerSession } from "@/lib/auth";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { priceSheetsEnabled } from "@/lib/pricing/feature";
import { storeOrderingEnabled } from "@/lib/pricing/store-order-feature";
import { supabaseRequest } from "@/lib/store";

const headers = { "Cache-Control": "no-store" };

/** Same company_notifications/read/processed contract as the existing company inbox. */
export async function GET() {
  const session = await getCustomerSession();
  if (!session?.userId) return NextResponse.json({ message: "로그인을 확인해 주세요." }, { status: 401, headers });
  if (!canManagePriceSheets(session) && session.workspaceRole !== "sales")
    return NextResponse.json({ message: "주문을 볼 권한이 없습니다." }, { status: 403, headers });
  if (!priceSheetsEnabled() || !storeOrderingEnabled() || !isFeatureEnabled("PRICING", session.companyId)
    || !isFeatureEnabled("STORE_ORDERING", session.companyId))
    return NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404, headers });
  try {
    // Filter before limiting: other notification types must not bury pending orders.
    // Only a capped badge count leaves the server; no order IDs or store details.
    const rows = await supabaseRequest<Array<{ id: string }>>(
      `company_notifications?select=id&company_id=eq.${encodeURIComponent(session.companyId)}` +
      "&notification_type=eq.new_order&processed_at=is.null&limit=100",
    );
    return NextResponse.json({ count: Math.min(rows.length, 100) }, { headers });
  } catch {
    return NextResponse.json({ message: "새 주문 알림을 불러오지 못했습니다." }, { status: 503, headers });
  }
}
