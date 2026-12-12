import { NextRequest, NextResponse } from "next/server";
import { getCustomerSession } from "@/lib/auth";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { orderPushEnabled, pushEndpointHash, validPushEndpoint, validPushKeys } from "@/lib/order-push";
import { supabaseRequest } from "@/lib/store";

const headers = { "Cache-Control": "no-store" };
async function access() {
  const session = await getCustomerSession();
  if (!session?.userId) return NextResponse.json({ message: "로그인을 확인해 주세요." }, { status: 401, headers });
  const legacyAllowed = canManagePriceSheets(session) || session.workspaceRole === "sales";
  if (!gateByPermission(session, "orders_fulfillment", legacyAllowed, process.env.ROLE_PERMISSIONS_ENABLED === "true"))
    return NextResponse.json({ message: "주문 알림 권한이 없습니다." }, { status: 403, headers });
  if (!orderPushEnabled(session.companyId)) return NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404, headers });
  return session;
}
export async function GET(request: NextRequest) {
  const session = await access(); if (session instanceof NextResponse) return session;
  const publicKey = process.env.ORDER_PUSH_VAPID_PUBLIC_KEY;
  if (!publicKey || !process.env.ORDER_PUSH_VAPID_PRIVATE_KEY || !process.env.ORDER_PUSH_VAPID_SUBJECT)
    return NextResponse.json({ message: "주문 알림 준비 중입니다. 관리자에게 문의해 주세요." }, { status: 503, headers });
  const hash = request?.nextUrl.searchParams.get("endpointHash");
  if (hash && !/^[0-9a-f]{64}$/.test(hash)) return NextResponse.json({ message: "구독 정보를 확인해 주세요." }, { status: 400, headers });
  try {
    const rows = hash ? await supabaseRequest<Array<{ enabled: boolean; expires_at: string | null }>>(`order_push_subscriptions?select=enabled,expires_at&company_id=eq.${encodeURIComponent(session.companyId)}&user_id=eq.${encodeURIComponent(session.userId!)}&endpoint_hash=eq.${hash}&limit=1`) : [];
    return NextResponse.json({ publicKey, enabled: rows[0]?.enabled === true && (!rows[0].expires_at || new Date(rows[0].expires_at).getTime() > Date.now()) }, { headers });
  } catch { return NextResponse.json({ message: "알림 상태를 확인하지 못했습니다." }, { status: 503, headers }); }
}
async function change(request: NextRequest, enabled: boolean) {
  const session = await access(); if (session instanceof NextResponse) return session;
  if (request.headers.get("origin") !== request.nextUrl.origin) return NextResponse.json({ message: "요청 출처를 확인해 주세요." }, { status: 403, headers });
  try {
    const text = await request.text();
    if (text.length > 12000) throw new Error("invalid_body");
    const body: { endpoint?: unknown; keys?: unknown; expirationTime?: unknown } = JSON.parse(text);
    if (!validPushEndpoint(body.endpoint) || (enabled && !validPushKeys(body.keys)))
      return NextResponse.json({ message: "알림 구독 정보를 확인해 주세요." }, { status: 400, headers });
    const hash = pushEndpointHash(body.endpoint);
    const scope = `company_id=eq.${encodeURIComponent(session.companyId)}&user_id=eq.${encodeURIComponent(session.userId!)}`;
    const endpoint = `endpoint_hash=eq.${hash}`;
    // Verify active membership again: signed but stale sessions cannot register a device.
    const members = await supabaseRequest<Array<{ role: string }>>(`company_members?select=role&${scope}&status=eq.active&limit=1`);
    if (!members[0])
      return NextResponse.json({ message: "활성 직원 권한을 확인해 주세요." }, { status: 403, headers });
    if (!enabled) {
      await supabaseRequest(`order_push_subscriptions?${scope}&${endpoint}`, { method: "DELETE" });
      return NextResponse.json({ enabled: false }, { headers });
    }
    const existing = await supabaseRequest<Array<{ id: string; company_id: string; user_id: string }>>(`order_push_subscriptions?select=id,company_id,user_id&${endpoint}&limit=1`);
    if (existing[0] && (existing[0].company_id !== session.companyId || existing[0].user_id !== session.userId))
      return NextResponse.json({ message: "이 기기의 이전 알림 구독을 해제한 뒤 다시 시도해 주세요." }, { status: 409, headers });
    const expiration = body.expirationTime;
    if (expiration != null && (typeof expiration !== "number" || !Number.isFinite(expiration) || expiration <= Date.now() || expiration > 8640000000000000))
      return NextResponse.json({ message: "구독 유효기간을 확인해 주세요." }, { status: 400, headers });
    if (!validPushKeys(body.keys)) throw new Error("invalid_keys");
    const row = { company_id: session.companyId, user_id: session.userId, endpoint_hash: hash, endpoint: body.endpoint,
      p256dh: body.keys.p256dh, auth: body.keys.auth, enabled: true, expires_at: expiration ? new Date(expiration).toISOString() : null, updated_at: new Date().toISOString() };
    await supabaseRequest(existing[0] ? `order_push_subscriptions?${scope}&${endpoint}` : "order_push_subscriptions", {
      method: existing[0] ? "PATCH" : "POST", body: JSON.stringify(row), headers: { Prefer: "return=minimal" },
    });
    return NextResponse.json({ enabled: true }, { headers });
  } catch { return NextResponse.json({ message: "구독을 저장하지 못했습니다. 다시 시도해 주세요." }, { status: 503, headers }); }
}
export async function POST(request: NextRequest) { return change(request, true); }
export async function DELETE(request: NextRequest) { return change(request, false); }
