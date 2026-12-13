import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { getSupabaseConfig, supabaseRequest } from "@/lib/store/00-core";
export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isolated(company: string) {
  if (!["development", "test"].includes(process.env.NODE_ENV || "") || process.env.VERCEL_ENV ||
    process.env.ORDER_POST_DISPATCH_REVERSAL_ENABLED !== "true" ||
    !(process.env.ORDER_POST_DISPATCH_REVERSAL_COMPANY_IDS || "").split(",").some(id => id.trim() === company)) return false;
  try {
    const url = new URL(getSupabaseConfig()?.url || "");
    return url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch { return false; }
}
export async function POST(request: NextRequest) {
  const auth = await getRequestAuthScope(request);
  if (!auth.ok) return NextResponse.json({ message: "로그인이 필요합니다." }, { status: 401 });
  if (!auth.companyId || !isolated(auth.companyId)) return NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404 });
  const actor = auth.customerSession;
  if (!actor?.userId || !UUID.test(actor.userId) || !canManagePriceSheets(actor) || !scopeHasCapability(auth, "manage_sales") ||
    !gateByPermission(actor, "orders_fulfillment", true, process.env.ROLE_PERMISSIONS_ENABLED === "true"))
    return NextResponse.json({ message: "주문을 취소할 권한이 없습니다." }, { status: 403 });
  if (request.headers.get("origin") !== request.nextUrl.origin) return NextResponse.json({ message: "같은 서비스 화면에서 요청해 주세요." }, { status: 403 });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ message: "요청을 확인해 주세요." }, { status: 400 });
  const input = body as Record<string, unknown>;
  if (input.companyId !== undefined && input.companyId !== auth.companyId) return NextResponse.json({ message: "회사 범위를 확인해 주세요." }, { status: 403 });
  const { orderId, revision, reason, idempotencyKey } = input;
  const name = actor.name?.trim() || "고객사 담당자";
  if (typeof orderId !== "string" || !UUID.test(orderId) || typeof revision !== "number" || !Number.isSafeInteger(revision) ||
    revision < 1 || revision >= 2147483647 || typeof reason !== "string" || !reason.trim() || Array.from(reason.trim()).length > 500 ||
    typeof idempotencyKey !== "string" || !UUID.test(idempotencyKey) || Array.from(name).length > 200)
    return NextResponse.json({ message: "주문·버전·재시도 키와 취소 사유를 확인해 주세요." }, { status: 400 });
  try {
    const result = await supabaseRequest<Record<string, unknown>>("rpc/reverse_dispatched_store_order_v1", { method: "POST", body: JSON.stringify({
      p_company_id: auth.companyId, p_order_id: orderId, p_expected_revision: revision, p_reason: reason.trim(),
      p_idempotency_key: idempotencyKey, p_actor_user_id: actor.userId, p_actor_name: name,
    }) });
    if (!result || result.orderId !== orderId || result.status !== "cancelled" || result.revision !== revision + 1 ||
      result.documentStatus !== "cancelled" || typeof result.documentId !== "string" || !UUID.test(result.documentId) || typeof result.replayed !== "boolean")
      return NextResponse.json({ message: "취소 결과를 확인하지 못했습니다. 같은 재시도 키를 유지하고 주문을 조회해 주세요." }, { status: 502 });
    return NextResponse.json({ orderId: result.orderId, status: result.status, revision: result.revision,
      documentId: result.documentId, documentStatus: result.documentStatus, replayed: result.replayed }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const code = (error instanceof Error ? error.message : "").match(/\bpost_dispatch_order_reversal_([a-z_]+)\b/)?.[1];
    const messages: Record<string, string> = {
      invalid_request: "주문과 취소 사유를 확인해 주세요.", actor_forbidden: "주문을 취소할 권한이 없습니다.",
      state_conflict: "주문 상태나 버전이 바뀌었습니다. 다시 조회해 주세요.",
      document_conflict: "연결된 확정 매출 전표를 확인해 주세요.",
      idempotency_conflict: "같은 재시도 키의 요청 내용이 다릅니다. 기존 결과를 확인해 주세요.",
      idempotency_corrupt: "기존 취소 기록을 확인해야 합니다. 다시 제출하지 마세요.",
      payment_linked: "입금 배분이 연결돼 있어 취소할 수 없습니다.",
      return_linked: "확정 반품이 연결돼 있어 취소할 수 없습니다.",
      tax_invoice_linked: "세금계산서가 연결되거나 잠겨 있어 취소할 수 없습니다.",
      dependencies_missing: "격리 환경의 취소 계약이 준비되지 않았습니다.",
    };
    const known = code && messages[code];
    const status = !known ? 500 : code === "actor_forbidden" ? 403 : code === "invalid_request" ? 400 : code === "dependencies_missing" ? 503 : 409;
    return NextResponse.json({ code: known ? "post_dispatch_order_reversal_" + code : "post_dispatch_order_reversal_failed",
      message: known || "취소 결과를 확인하지 못했습니다. 같은 재시도 키를 유지하고 주문을 조회해 주세요." }, { status });
  }
}
