import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope } from "@/lib/auth";
import { supabaseRequest } from "@/lib/store";
import { isStoreAccessPasswordReadEnabled } from "@/lib/store/07-store-access-password-feature";
import { recordSensitiveAccessLog } from "@/lib/store/07-sensitive-access-logs";

export const dynamic = "force-dynamic";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return NextResponse.json({ message: "같은 화면에서 다시 시도해 주세요." }, { status: 403 });

  const auth = await getRequestAuthScope(request);
  const session = auth.ok ? auth.customerSession : null;
  if (!auth.ok || !auth.companyId || !session?.userId || !session.companyMemberId || !session.duties?.includes("delivery"))
    return NextResponse.json({ message: "로그인이 필요합니다." }, { status: 401 });
  if (!isStoreAccessPasswordReadEnabled(auth.companyId))
    return NextResponse.json({ message: "기능이 열리지 않았습니다." }, { status: 404 });

  const body = await request.json().catch(() => null) as { routeStopId?: unknown } | null;
  const routeStopId = typeof body?.routeStopId === "string" ? body.routeStopId : "";
  if (!uuid.test(routeStopId)) return NextResponse.json({ message: "배송 정류장을 다시 확인해 주세요." }, { status: 400 });

  try {
    const stops = await supabaseRequest<Array<{ customer_id: string }>>(
      `delivery_route_stops?select=customer_id&id=eq.${encodeURIComponent(routeStopId)}&company_id=eq.${encodeURIComponent(auth.companyId)}&driver_member_id=eq.${encodeURIComponent(session.companyMemberId)}&route_date=eq.${today()}&stop_type=eq.delivery&status=in.(planned,arrived)&limit=1`,
    );
    const stop = stops[0];
    if (!stop) throw new Error("store_access_password_read_forbidden");
    const accounts = await supabaseRequest<Array<{ store_profile_id: string }>>(
      `store_accounts?select=store_profile_id&company_id=eq.${encodeURIComponent(auth.companyId)}&customer_id=eq.${encodeURIComponent(stop.customer_id)}&status=eq.active&limit=1`,
    );
    const storeProfileId = accounts[0]?.store_profile_id;
    if (!storeProfileId) throw new Error("store_access_password_read_forbidden");
    const accessPassword = await supabaseRequest<string | null>("rpc/read_store_access_password_v1", {
      method: "POST",
      body: JSON.stringify({
        p_actor_user: session.userId,
        p_company: auth.companyId,
        p_route_stop: routeStopId,
        p_store_profile: storeProfileId,
      }),
    });
    if (!(await recordSensitiveAccessLog({
      actorName: session.name || "배송기사", actorRole: "delivery", actorUserId: session.userId, companyId: auth.companyId,
      item: "access_password", pagePath: "/mobile/today/store-access-password/reveal", storeId: stop.customer_id,
    }))) throw new Error("store_access_password_audit_failed");
    return NextResponse.json({ accessPassword }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ message: "출입 정보를 확인할 권한이 없습니다." }, { status: 403 });
  }
}
