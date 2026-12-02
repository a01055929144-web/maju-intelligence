import { NextRequest, NextResponse } from "next/server";
import { isId } from "@/domains/pricing/document";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { readStorefront } from "@/lib/pricing/storefront";
import { getStoreOrderMemberContext } from "@/lib/store/07-store-member-context";
import { supabaseRequest } from "@/lib/store";

export const dynamic = "force-dynamic";

type CartLine = { product_id: string; promotion_id: string | null; quantity: number;
  updated_at: string; updated_by_member_id: string; updated_by_name: string };

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try { return new URL(origin).host.toLowerCase() === (request.headers.get("host") || request.nextUrl.host).toLowerCase(); }
  catch { return false; }
}

async function scope(token: unknown) {
  if (typeof token !== "string" || token.length > 200) return null;
  const store = await readStorefront(token);
  if (!store || !isFeatureEnabled("STORE_SHARED_CART", store.companyId)) return null;
  const member = await getStoreOrderMemberContext({ companyId: store.companyId, customerId: store.customerId });
  if (!member || member.status !== "active" || member.companyId !== store.companyId || member.customerId !== store.customerId ||
    !isId(member.storeAccountId) || !isId(member.authUserId) || !["owner", "manager", "staff"].includes(member.role)) return null;
  return { store, member };
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ message: "같은 화면에서 다시 시도해 주세요." }, { status: 403 });
  try {
    const body = await request.json() as { token?: unknown };
    const found = await scope(body.token);
    if (!found) return NextResponse.json({ message: "이 매장의 구성원으로 로그인한 뒤 이용해 주세요." }, { status: 403 });
    const rows = await supabaseRequest<CartLine[]>("rpc/store_order_cart_lines_v2", { method: "POST", body: JSON.stringify({
      p_company: found.store.companyId, p_account: found.member.storeAccountId, p_user: found.member.authUserId,
    }) });
    return NextResponse.json({ lines: rows.map(row => ({ productId: row.product_id, promotionId: row.promotion_id,
      quantity: Number(row.quantity), updatedAt: row.updated_at, updatedByName: row.updated_by_name })) },
    { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ message: "공용 장바구니를 불러오지 못했습니다." }, { status: 500 }); }
}

export async function PUT(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ message: "같은 화면에서 다시 시도해 주세요." }, { status: 403 });
  try {
    const body = await request.json() as { token?: unknown; productId?: unknown; promotionId?: unknown; quantity?: unknown; expectedUpdatedAt?: unknown };
    if (!isId(body.productId) || (body.promotionId != null && !isId(body.promotionId)) || typeof body.quantity !== "number" ||
      !Number.isFinite(body.quantity) || body.quantity < 0 || body.quantity > 100000 || !Number.isInteger(body.quantity * 1000) ||
      (body.expectedUpdatedAt != null && typeof body.expectedUpdatedAt !== "string"))
      return NextResponse.json({ message: "장바구니 품목과 수량을 확인해 주세요." }, { status: 400 });
    const found = await scope(body.token);
    if (!found) return NextResponse.json({ message: "이 매장의 구성원으로 로그인한 뒤 이용해 주세요." }, { status: 403 });
    if (!found.store.lines.some(line => line.productId === body.productId && line.promotionId === (body.promotionId ?? null)))
      return NextResponse.json({ message: "현재 주문 가능한 품목이 아닙니다." }, { status: 409 });
    const result = await supabaseRequest<{ conflict: boolean; quantity: number; updatedAt: string | null; updatedByName?: string | null }>(
      "rpc/save_store_order_cart_line_v2", { method: "POST", body: JSON.stringify({ p_company: found.store.companyId,
        p_account: found.member.storeAccountId, p_user: found.member.authUserId, p_product: body.productId,
        p_promotion: body.promotionId ?? null, p_quantity: body.quantity, p_expected_updated_at: body.expectedUpdatedAt ?? null }) });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error && /Store member unavailable/.test(error.message)
      ? "매장 구성원 권한이 변경되었습니다. 다시 로그인해 주세요." : "공용 장바구니를 저장하지 못했습니다.";
    return NextResponse.json({ message }, { status: 409 });
  }
}
