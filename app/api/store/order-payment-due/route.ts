import { NextRequest, NextResponse } from "next/server";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { getStoreMemberContext } from "@/lib/store/07-store-member-context";
import { readStoreOrderPaymentDue } from "@/lib/store/08-store-order-payment-due";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const noStore = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest) {
  const companyId = request.nextUrl.searchParams.get("companyId") || "";
  const storeAccountId = request.nextUrl.searchParams.get("storeAccountId") || "";
  const orderId = request.nextUrl.searchParams.get("orderId") || "";
  if (![companyId, storeAccountId, orderId].every(value => uuid.test(value)) || !isFeatureEnabled("ERP_ORDER_DOCUMENTS", companyId))
    return NextResponse.json({ message: "확정 기한을 찾지 못했습니다." }, { status: 404, headers: noStore });
  try {
    if (!await getStoreMemberContext({ companyId, storeAccountId }))
      return NextResponse.json({ message: "확정 기한을 찾지 못했습니다." }, { status: 404, headers: noStore });
    const due = await readStoreOrderPaymentDue({ companyId, storeAccountId }, orderId);
    return due ? NextResponse.json({ due }, { headers: noStore })
      : NextResponse.json({ message: "확정 기한을 찾지 못했습니다." }, { status: 404, headers: noStore });
  } catch {
    return NextResponse.json({ message: "확정 기한을 불러오지 못했습니다." }, { status: 503, headers: noStore });
  }
}
