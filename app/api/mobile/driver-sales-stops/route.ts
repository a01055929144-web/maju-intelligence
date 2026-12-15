import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { recordPermitLeadAction, supabaseRequest } from "@/lib/store";
import { koreaToday, temporaryTodayFilter } from "../temporary-access";
import { nearestTo, orderVisits } from "@/domains/route/sales-visit-order";
import { SALES_REVISIT_DAYS, salesEligibleLeadFilter } from "@/lib/route/sales-lead-filter";

// 12/15 대표 "자동 추천으로 띄우기로": PC에서 보낸 동선이 없는 날, 기사가 휴대폰을 열면 지금 위치 근처
// 신규·영업 리드(최근 14일 안에 넣은 곳 빼고, ★ 우선)를 가까운 순으로 최대 8곳 골라 오늘 동선으로 넣는다(하루 한 번).
const AUTO_LIMIT = 8;
const AUTO_BOX = { lat: 0.018, lng: 0.023 }; // 약 2km
const kstDay = (offset: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date(Date.now() + offset * 86_400_000));
function coord(value: string | null, min: number, max: number) {
  const n = value === null ? NaN : Number(value);
  return Number.isFinite(n) && n > min && n < max ? n : null;
}
async function autoRecommend(companyId: string, memberId: string, memberName: string, date: string, me: { lat: number; lng: number }) {
  const q = encodeURIComponent;
  const box = `&latitude=gte.${me.lat - AUTO_BOX.lat}&latitude=lte.${me.lat + AUTO_BOX.lat}&longitude=gte.${me.lng - AUTO_BOX.lng}&longitude=lte.${me.lng + AUTO_BOX.lng}`;
  const [leads, recent, favorites] = await Promise.all([
    supabaseRequest<Array<{ id: string; latitude: number; longitude: number }>>(`business_permit_leads?select=id,latitude,longitude&${salesEligibleLeadFilter(companyId)}${box}&limit=500`),
    supabaseRequest<Array<{ lead_id: string | null }>>(`delivery_route_stops?select=lead_id&company_id=eq.${q(companyId)}&stop_type=eq.sales&route_date=gte.${kstDay(-(SALES_REVISIT_DAYS - 1))}&limit=5000`),
    supabaseRequest<Array<{ lead_id: string }>>(`company_lead_favorites?company_id=eq.${q(companyId)}&select=lead_id&limit=5000`).catch(() => []),
  ]);
  const skip = new Set(recent.map((row) => row.lead_id).filter(Boolean));
  const starred = new Set(favorites.map((row) => row.lead_id));
  const points = leads.filter((lead) => !skip.has(lead.id)).map((lead) => ({ id: lead.id, lat: lead.latitude, lng: lead.longitude }));
  const priority = nearestTo(points.filter((p) => starred.has(p.id)), me, AUTO_LIMIT);
  const fill = nearestTo(points.filter((p) => !starred.has(p.id)), priority[priority.length - 1] ?? me, AUTO_LIMIT - priority.length);
  const ordered = [...orderVisits(priority, me), ...orderVisits(fill, priority[priority.length - 1] ?? me)];
  if (!ordered.length) return 0;
  await supabaseRequest("delivery_route_stops", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(ordered.map((visit, index) => ({
    company_id: companyId, route_date: date, driver_member_id: memberId, driver_name_snapshot: memberName.slice(0, 100),
    stop_order: index + 1, stop_type: "sales", lead_id: visit.id, source: "manual",
  }))) });
  return ordered.length;
}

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
  const memberId = auth.customerSession.companyMemberId;
  const readStops = () => supabaseRequest<StopRow[]>(`delivery_route_stops?select=id,lead_id,stop_order,status,reason_code,handed_to_owner,business_permit_leads(business_name,address,latitude,longitude)&company_id=eq.${encodeURIComponent(auth.companyId)}&driver_member_id=eq.${encodeURIComponent(memberId)}&route_date=eq.${encodeURIComponent(date)}&stop_type=eq.sales&order=stop_order.asc`);
  let stops = await readStops();
  let auto = false;
  const lat = coord(request.nextUrl.searchParams.get("lat"), 32, 39.5), lng = coord(request.nextUrl.searchParams.get("lng"), 124, 132.5);
  if (!stops.length && request.nextUrl.searchParams.get("auto") === "1" && lat !== null && lng !== null && date === koreaToday() && !temporaryDate) {
    const added = await autoRecommend(auth.companyId, memberId, auth.customerSession.name || "직원", date, { lat, lng }).catch(() => 0);
    if (added) { stops = await readStops(); auto = true; }
  }
  return NextResponse.json({ auto, stops: stops.map((stop) => ({ id: stop.id, leadId: stop.lead_id, order: stop.stop_order, status: stop.status, reasonCode: stop.reason_code, handedToOwner: stop.handed_to_owner, name: stop.business_permit_leads?.business_name || "영업 매장", address: stop.business_permit_leads?.address || "",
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
