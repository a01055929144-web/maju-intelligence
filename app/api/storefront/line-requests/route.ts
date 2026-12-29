import { NextRequest, NextResponse } from "next/server";
import { parseLineRequests, saveStoreLineRequests } from "@/application/storefront/save-line-requests";
import { storeMemberSessionEnabled } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { priceSheetsEnabled } from "@/lib/pricing/feature";
import { storeOrderingEnabled } from "@/lib/pricing/store-order-feature";
import { readStorefront } from "@/lib/pricing/storefront";
import { getStoreOrderMemberContextForCompany } from "@/lib/store/07-store-member-context";
import { isStoreMemberCompanyAllowlisted } from "@/lib/store/07-store-member-feature";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** CC29-05 ②: 주문은 저장됐는데 품목 요청사항만 저장 못 했을 때 [요청사항만 다시 저장]이 부르는 길. 로그인한 매장 구성원만. */
export async function POST(request: NextRequest) {
  if (!priceSheetsEnabled() || !storeOrderingEnabled()) return NextResponse.json({ message: "Not found" }, { status: 404 });
  if (request.headers.get("origin") !== request.nextUrl.origin) return NextResponse.json({ message: "같은 화면에서 다시 시도해 주세요." }, { status: 403 });
  const body = await request.json().catch(() => null) as { token?: unknown; orderId?: unknown; expectedRevision?: unknown; lineRequests?: unknown } | null;
  const requests = parseLineRequests(body?.lineRequests);
  if (!body || typeof body.token !== "string" || body.token.length > 200 || typeof body.orderId !== "string" || !UUID.test(body.orderId)
    || !Number.isSafeInteger(body.expectedRevision) || requests === null || !requests.length) return NextResponse.json({ message: "요청사항을 확인해 주세요." }, { status: 400 });
  const store = await readStorefront(body.token);
  if (!store || !storeMemberSessionEnabled() || !isStoreMemberCompanyAllowlisted(store.companyId) || !isFeatureEnabled("STORE_LINE_REQUESTS", store.companyId))
    return NextResponse.json({ message: "Not found" }, { status: 404 });
  // 인증: 서명된 매장 링크 토큰(한 매장) + 검증된 매장 로그인 세션의 활성 구성원. 구성원의 매장이 토큰의 매장과 같아야 한다.
  const member = await getStoreOrderMemberContextForCompany(store.companyId);
  if (!member || member.customerId !== store.customerId) return NextResponse.json({ message: "이 매장의 활성 구성원으로 로그인해 주세요." }, { status: 403 });
  const outcome = await saveStoreLineRequests({ companyId: store.companyId, storeAccountId: member.storeAccountId, orderId: body.orderId, expectedRevision: Number(body.expectedRevision), requests });
  return outcome === "saved"
    ? NextResponse.json({ lineRequests: "saved" }, { headers: { "Cache-Control": "no-store" } })
    : NextResponse.json({ message: "요청사항을 저장하지 못했습니다. 주문이 바뀌었거나 마감됐을 수 있습니다." }, { status: 409 });
}
