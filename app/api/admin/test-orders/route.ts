import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";
import { adminTestOrderDeleteErrorMessage, isAdminTestOrderDeleteNotReady, parseAdminTestOrderDeleteInput } from "../../../../domains/order/admin-test-order-delete";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type OrderRow = { id: string; customer_id: string | null; delivery_date: string; status: string; known_total: number | null; submitted_at: string | null; store_order_lines: Array<{ id: string }> };

/** MAJU 관리자(super_admin) 세션 + 회사별 플래그(기본 OFF). 통과하지 못하면 응답을 돌려준다. */
async function guard(companyId: string | null) {
  const session = await requireAdminSession();
  if (!session) return { response: NextResponse.json({ message: "로그인이 필요합니다." }, { status: 401 }) };
  if (session.role !== "super_admin") return { response: NextResponse.json({ message: "대표 관리자 권한이 필요합니다." }, { status: 403 }) };
  if (!companyId || !UUID.test(companyId)) return { response: NextResponse.json({ message: "회사를 선택해 주세요." }, { status: 400 }) };
  if (!isFeatureEnabled("ADMIN_TEST_ORDER_DELETE", companyId)) return { response: NextResponse.json({ message: "준비 중인 기능입니다." }, { status: 404 }) };
  return { session };
}

export async function GET(request: Request) {
  const companyId = new URL(request.url).searchParams.get("companyId");
  const checked = await guard(companyId);
  if (!checked.session) return checked.response;
  try {
    const orders = await supabaseRequest<OrderRow[]>(`store_orders?select=id,customer_id,delivery_date,status,known_total,submitted_at,store_order_lines(id)&company_id=eq.${companyId}&order=submitted_at.desc.nullslast&limit=100`);
    const customerIds = Array.from(new Set(orders.map((order) => order.customer_id).filter((id): id is string => Boolean(id))));
    const customers = customerIds.length
      ? await supabaseRequest<Array<{ id: string; customer_name: string }>>(`normalized_customers?select=id,customer_name&company_id=eq.${companyId}&id=in.(${customerIds.join(",")})`)
      : [];
    const names = new Map(customers.map((row) => [row.id, row.customer_name]));
    return NextResponse.json({ orders: orders.map((order) => ({
      id: order.id, storeName: (order.customer_id && names.get(order.customer_id)) || "이름 없음", deliveryDate: order.delivery_date, status: order.status,
      total: order.known_total ?? 0, lineCount: order.store_order_lines.length, submittedAt: order.submitted_at,
    })) });
  } catch (error) {
    console.error("[admin/test-orders] list failed", error);
    return NextResponse.json({ message: "주문 목록을 불러오지 못했습니다." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const input = parseAdminTestOrderDeleteInput(body);
  const checked = await guard(input?.companyId ?? ((body as { companyId?: string } | null)?.companyId ?? null));
  if (!checked.session) return checked.response;
  if (!input) return NextResponse.json({ message: "주문 1~20건과 사유(2자 이상)를 확인해 주세요." }, { status: 400 });

  // 한 건씩 각자 트랜잭션. 일부만 실패해도 지운 건 되돌릴 수 없으므로 건별 결과를 모두 돌려준다.
  const results: Array<{ orderId: string; ok: boolean; message?: string }> = [];
  for (const orderId of input.orderIds) {
    try {
      await supabaseRequest("rpc/admin_delete_test_store_order_v1", { method: "POST", body: JSON.stringify({
        p_company: input.companyId, p_order: orderId, p_reason: input.reason, p_admin_user: checked.session.userId, p_admin_name: checked.session.name,
      }) });
      results.push({ orderId, ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (isAdminTestOrderDeleteNotReady(message)) {
        return NextResponse.json({ code: "order_delete_not_ready", message: "테스트 주문 삭제 기능을 준비 중입니다. 잠시 뒤 다시 시도해 주세요.", results }, { status: 503 });
      }
      if (!/order_delete_/.test(message)) console.error("[admin/test-orders] delete failed", error);
      results.push({ orderId, ok: false, message: adminTestOrderDeleteErrorMessage(message) });
    }
  }
  return NextResponse.json({ results }, { status: results.every((row) => row.ok) ? 200 : 207 });
}
