import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope } from "@/lib/auth";
import { recordSensitiveAccessLog } from "@/lib/store/07-sensitive-access-logs";
import { isMissingColumnError } from "@/lib/store/00-supabase-helpers";
import { supabaseRequest } from "@/lib/store";

export const dynamic = "force-dynamic";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());

async function authorize(request: NextRequest) {
  const auth = await getRequestAuthScope(request);
  const session = auth.ok ? auth.customerSession : null;
  const stopId = request.nextUrl.searchParams.get("stopId") || "";
  if (!auth.ok || !auth.companyId || !session?.companyMemberId || !session.userId || !session.duties?.includes("delivery")) return { status: 401 as const };
  if (!uuid.test(stopId)) return { status: 400 as const };
  const stops = await supabaseRequest<Array<{ customer_id: string; order_id: string | null }>>(
    `delivery_route_stops?select=customer_id,order_id&id=eq.${encodeURIComponent(stopId)}&company_id=eq.${encodeURIComponent(auth.companyId)}&driver_member_id=eq.${encodeURIComponent(session.companyMemberId)}&route_date=eq.${today()}&stop_type=eq.delivery&status=in.(planned,arrived)&limit=1`,
  );
  const stop = stops[0];
  if (!stop?.order_id) return { status: 404 as const };
  return { auth, session, stop, stopId };
}

async function audit(input: Awaited<ReturnType<typeof authorize>>, action: "reveal" | "tel") {
  if ("status" in input) return false;
  return recordSensitiveAccessLog({
    actorName: input.session.name || "배송기사", actorUserId: input.session.userId, actorRole: "delivery", companyId: input.auth.companyId!,
    item: "owner_phone", pagePath: `/mobile/today/driver-stop-contact/${action}`, storeId: input.stop.customer_id,
  });
}

export async function GET(request: NextRequest) {
  const access = await authorize(request);
  if ("status" in access) return NextResponse.json({ message: "배송 연락처를 볼 수 없습니다." }, { status: access.status });
  let orders: Array<{ delivery_recipient_phone_snapshot: string | null }>;
  try {
    orders = await supabaseRequest(
      `store_orders?select=delivery_recipient_phone_snapshot&id=eq.${encodeURIComponent(access.stop.order_id!)}&company_id=eq.${encodeURIComponent(access.auth.companyId!)}&customer_id=eq.${encodeURIComponent(access.stop.customer_id)}&limit=1`,
    );
  } catch (error) {
    if (isMissingColumnError(error) && String(error).includes("delivery_recipient_phone_snapshot"))
      return NextResponse.json({ message: "연락처 준비 중" }, { status: 503 });
    throw error;
  }
  const phone = orders[0]?.delivery_recipient_phone_snapshot?.trim();
  if (!phone || !(await audit(access, "reveal"))) return NextResponse.json({ message: "배송 연락처를 볼 수 없습니다." }, { status: 404 });
  return NextResponse.json({ phone }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) return NextResponse.json({ message: "같은 화면에서 다시 시도해 주세요." }, { status: 403 });
  const access = await authorize(request);
  if ("status" in access) return NextResponse.json({ message: "전화 요청을 기록할 수 없습니다." }, { status: access.status });
  if (!(await audit(access, "tel"))) return NextResponse.json({ message: "전화 요청을 기록할 수 없습니다." }, { status: 503 });
  return NextResponse.json({ ok: true });
}
