import { NextRequest, NextResponse } from "next/server";
import { parseFixedOrderBoard, saveFixedOrderBoard } from "@/application/storefront/save-fixed-order-board";
import { readStorefront } from "@/lib/pricing/storefront";
import { getStoreMemberContext, getStoreOrderMemberContext } from "@/lib/store/07-store-member-context";
import { storeFixedOrderBoardEnabled } from "@/lib/store/07-store-fixed-board-feature";

export const dynamic = "force-dynamic";

const unavailable = () => NextResponse.json({ message: "고정 발주판을 사용할 수 없습니다." }, { status: 404 });

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try { return new URL(origin).host.toLowerCase() === (request.headers.get("host") || request.nextUrl.host).toLowerCase(); }
  catch { return false; }
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ message: "같은 화면에서 다시 시도해 주세요." }, { status: 403 });
  try {
    const body = await request.json() as Record<string, unknown>;
    if (typeof body.token !== "string" || body.token.length > 200) return unavailable();
    const productIds = parseFixedOrderBoard(body.productIds);
    if (!productIds) return NextResponse.json({ message: "발주판 품목 순서를 확인해 주세요." }, { status: 400 });
    const store = await readStorefront(body.token);
    if (!store || !storeFixedOrderBoardEnabled(store.companyId)) return unavailable();
    const scopedMember = await getStoreOrderMemberContext({ companyId: store.companyId, customerId: store.customerId });
    const member = scopedMember && await getStoreMemberContext({ companyId: scopedMember.companyId, storeAccountId: scopedMember.storeAccountId });
    if (!scopedMember || !member || member.status !== "active" || member.companyId !== store.companyId || scopedMember.customerId !== store.customerId)
      return NextResponse.json({ message: "이 매장의 구성원으로 로그인해 주세요." }, { status: 403 });
    await saveFixedOrderBoard({ companyId: store.companyId, customerId: store.customerId, productIds });
    return NextResponse.json({ saved: true, productIds }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ message: "고정 발주판을 저장하지 못했습니다." }, { status: 500 });
  }
}
