import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { recordPermitLeadAction, supabaseRequest } from "@/lib/store";
import { koreaToday, temporaryTodayFilter } from "../temporary-access";

export const dynamic = "force-dynamic";

type StopRow = { id: string; lead_id: string; stop_order: number; status: string; reason_code: string | null; handed_to_owner: boolean | null; business_permit_leads: { business_name: string; address: string | null; latitude?: number | null; longitude?: number | null } | null };

function scope(request: NextRequest) {
  return getRequestAuthScope(request);
}

export async function GET(request: NextRequest) {
  const auth = await scope(request);
  if (!auth.ok || !auth.companyId || !auth.customerSession?.companyMemberId) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  if (!isFeatureEnabled("DRIVER_SALES_STOPS", auth.companyId)) return NextResponse.json({ stops: [] });
  const requestedDate = request.nextUrl.searchParams.get("date") || koreaToday();
  const temporaryDate = await temporaryTodayFilter(auth.companyId, auth.customerSession.userId);
  const date = temporaryDate ? koreaToday() : requestedDate;
  const stops = await supabaseRequest<StopRow[]>(`delivery_route_stops?select=id,lead_id,stop_order,status,reason_code,handed_to_owner,business_permit_leads(business_name,address,latitude,longitude)&company_id=eq.${encodeURIComponent(auth.companyId)}&driver_member_id=eq.${encodeURIComponent(auth.customerSession.companyMemberId)}&route_date=eq.${encodeURIComponent(date)}&stop_type=eq.sales&order=stop_order.asc`);
  return NextResponse.json({ stops: stops.map((stop) => ({ id: stop.id, leadId: stop.lead_id, order: stop.stop_order, status: stop.status, reasonCode: stop.reason_code, handedToOwner: stop.handed_to_owner, name: stop.business_permit_leads?.business_name || "영업 매장", address: stop.business_permit_leads?.address || "",
    ...(typeof stop.business_permit_leads?.latitude === "number" && typeof stop.business_permit_leads?.longitude === "number" ? { lat: stop.business_permit_leads.latitude, lng: stop.business_permit_leads.longitude } : {}) })) });
}

export async function POST(request: NextRequest) {
  const auth = await scope(request);
  if (!auth.ok || !auth.companyId || !auth.customerSession?.companyMemberId) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  if (!isFeatureEnabled("DRIVER_SALES_STOPS", auth.companyId)) return NextResponse.json({ message: "기능이 열리지 않았습니다." }, { status: 404 });
  const body = await request.json().catch(() => null) as { stopId?: string; outcome?: "completed" | "closed" | "moved_or_closed" | "refused" | "no_time"; handedToOwner?: boolean; latitude?: unknown; longitude?: unknown } | null;
  if (!body?.stopId || !/^[0-9a-f-]{36}$/i.test(body.stopId) || !body.outcome) return NextResponse.json({ message: "처리 값을 확인해 주세요." }, { status: 400 });
  const temporaryDate = await temporaryTodayFilter(auth.companyId, auth.customerSession.userId);
  const rows = await supabaseRequest<Array<{ id: string; lead_id: string }>>(`delivery_route_stops?select=id,lead_id&id=eq.${encodeURIComponent(body.stopId)}&company_id=eq.${encodeURIComponent(auth.companyId)}&driver_member_id=eq.${encodeURIComponent(auth.customerSession.companyMemberId)}${temporaryDate}&stop_type=eq.sales&status=in.(planned,arrived)&limit=1`);
  const stop = rows[0];
  if (!stop) return NextResponse.json({ message: "처리할 영업 정류장을 찾지 못했습니다." }, { status: 404 });
  const completed = body.outcome === "completed";
  // 2026-12-15: 넣고 옴을 누른 곳의 GPS(있을 때만, 국내 범위). 기록은 이 정류장 칸에만 남는다.
  const lat = typeof body.latitude === "number" && body.latitude > 32 && body.latitude < 39.5 ? body.latitude : null;
  const lng = typeof body.longitude === "number" && body.longitude > 124 && body.longitude < 132.5 ? body.longitude : null;
  const gps = lat !== null && lng !== null ? { completed_latitude: lat, completed_longitude: lng, ...(completed ? { arrived_latitude: lat, arrived_longitude: lng } : {}) } : {};
  const now = new Date().toISOString();
  const updated = await supabaseRequest<Array<{ id: string }>>(`delivery_route_stops?id=eq.${encodeURIComponent(stop.id)}&company_id=eq.${encodeURIComponent(auth.companyId)}${temporaryDate}&status=in.(planned,arrived)`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(completed ? { status: "completed", arrived_at: now, completed_at: now, handed_to_owner: body.handedToOwner === true, reason_code: null, updated_at: now, ...gps } : { status: "not_delivered", completed_at: now, handed_to_owner: false, reason_code: body.outcome, updated_at: now, ...gps }) });
  if (!updated.length) return NextResponse.json({ message: "이미 처리된 정류장입니다." }, { status: 409 });
  if (completed) await recordPermitLeadAction(auth.companyId, stop.lead_id, { actionType: "quote", actorName: auth.customerSession.name || "배송기사", collateralTypes: ["단가표"], memo: `단가표 전달 · 기사 · ${now}`, result: "견적 전달" });
  else if (body.outcome === "moved_or_closed" || body.outcome === "refused") await recordPermitLeadAction(auth.companyId, stop.lead_id, { actionType: body.outcome === "moved_or_closed" ? "exclude" : "status", actorName: auth.customerSession.name || "배송기사", memo: body.outcome === "moved_or_closed" ? "폐업" : "기존 거래처 유지", result: body.outcome === "moved_or_closed" ? "제외" : "거절" });
  return NextResponse.json({ completedAt: now, ok: true, status: completed ? "견적 발송" : "not_delivered", stopId: stop.id });
}
