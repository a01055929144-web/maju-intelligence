import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { recordPermitLeadAction, supabaseRequest } from "@/lib/store";
import { koreaToday, temporaryTodayFilter } from "../temporary-access";
import { SALES_REVISIT_DAYS, salesEligibleLeadFilter } from "@/lib/route/sales-lead-filter";
import { orderSalesVisitPlan, SALES_VISIT_PLAN_MAX } from "@/domains/route/sales-visit-plan";

// 12/15 대표: 새벽 배송하면서 전단을 넣는 일이라 하루 정량(10곳·20곳)을 미리 보낼 수 없다.
// 지금 위치 근처 신규·영업 리드를 가까운 순으로 보여 주고, 기사가 상황 따라 넣은 곳만 [넣고 옴]으로 바로 기록한다.
const NEARBY_BOX = { lat: 0.009, lng: 0.0115 }; // 약 1km
const NEARBY_LIMIT = 8;
const kstDay = (offset: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date(Date.now() + offset * 86_400_000));
function coord(value: unknown, min: number, max: number) {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) && n > min && n < max ? n : null;
}
function meters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return Math.round(6_371_000 * 2 * Math.asin(Math.sqrt(h)));
}
// 12/27 [가는 길] 시간 대비 최다 매장: 반경·개수를 넓혀 받을 수 있다(기본은 기사 [오늘]의 1km·8곳 그대로).
// 12/28 대표 "업종 필터(양식)에 중식·한식이 섞임": [가는 길] 후보도 리드 목록과 같은 지역·업종으로 거른다.
function nearbyScopeFilter(params: URLSearchParams) {
  const industries = Array.from(new Set(params.getAll("industry").map((value) => value.trim()).filter(Boolean))).slice(0, 30).filter((value) => value.length <= 100);
  const regions = Array.from(new Set(params.getAll("region").map((value) => value.trim()))).filter((value) => /^[가-힣]{1,10}\s[가-힣0-9]{1,20}$/.test(value)).slice(0, 10);
  const q = encodeURIComponent;
  return (industries.length ? `&industry_primary=in.(${industries.map((value) => q(`"${value}"`)).join(",")})` : "")
    + (regions.length ? `&or=(${regions.map((region) => { const [province, ...rest] = region.split(/\s+/); return `administrative_area.like.${q(`"${province}*${rest.join(" ")}"`)}`; }).join(",")})` : "");
}

async function nearbyLeads(companyId: string, me: { lat: number; lng: number }, wide?: { radiusM: number; limit: number }, scopeFilter = "") {
  const q = encodeURIComponent;
  const latSpan = wide ? wide.radiusM / 111_000 : NEARBY_BOX.lat;
  const lngSpan = wide ? wide.radiusM / (111_000 * Math.cos((me.lat * Math.PI) / 180)) : NEARBY_BOX.lng;
  const box = `&latitude=gte.${me.lat - latSpan}&latitude=lte.${me.lat + latSpan}&longitude=gte.${me.lng - lngSpan}&longitude=lte.${me.lng + lngSpan}${scopeFilter}`;
  const [leads, recent, favorites] = await Promise.all([
    supabaseRequest<Array<{ id: string; business_name: string; address: string | null; latitude: number; longitude: number; open_date: string | null; permit_date: string | null }>>(`business_permit_leads?select=id,business_name,address,latitude,longitude,open_date,permit_date&${salesEligibleLeadFilter(companyId)}${box}&limit=${wide ? 1000 : 500}`),
    supabaseRequest<Array<{ lead_id: string | null }>>(`delivery_route_stops?select=lead_id&company_id=eq.${q(companyId)}&stop_type=eq.sales&route_date=gte.${kstDay(-(SALES_REVISIT_DAYS - 1))}&status=neq.planned&limit=5000`),
    supabaseRequest<Array<{ lead_id: string }>>(`company_lead_favorites?company_id=eq.${q(companyId)}&select=lead_id&limit=5000`).catch(() => []),
  ]);
  const skip = new Set(recent.map((row) => row.lead_id).filter(Boolean));
  const starred = new Set(favorites.map((row) => row.lead_id));
  // 12/15 대표: ★(팔로업)한 매장은 최근에 넣었어도 다시 들르도록 근처 목록 맨 위에 둔다.
  return leads.filter((lead) => starred.has(lead.id) || !skip.has(lead.id))
    .map((lead) => ({ leadId: lead.id, name: lead.business_name, address: lead.address || "", lat: lead.latitude, lng: lead.longitude, openDate: lead.open_date || lead.permit_date || null, starred: starred.has(lead.id), recent: skip.has(lead.id), distanceM: meters(me, { lat: lead.latitude, lng: lead.longitude }) }))
    .filter((lead) => !wide || lead.distanceM <= wide.radiusM)
    .sort((a, b) => Number(b.starred) - Number(a.starred) || a.distanceM - b.distanceM).slice(0, wide ? wide.limit : NEARBY_LIMIT);
}

function wideNearby(params: URLSearchParams) {
  const radius = Number(params.get("radiusM"));
  if (!Number.isFinite(radius) || radius <= 0) return undefined;
  const limit = Number(params.get("limit"));
  return { limit: Math.min(120, Math.max(8, Number.isFinite(limit) ? Math.round(limit) : 60)), radiusM: Math.min(5000, Math.max(300, Math.round(radius))) };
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
  const stops = await readStops();
  const lat = coord(request.nextUrl.searchParams.get("lat"), 32, 39.5), lng = coord(request.nextUrl.searchParams.get("lng"), 124, 132.5);
  const nearby = request.nextUrl.searchParams.get("nearby") === "1" && lat !== null && lng !== null && !temporaryDate
    ? await nearbyLeads(auth.companyId, { lat, lng }, wideNearby(request.nextUrl.searchParams), nearbyScopeFilter(request.nextUrl.searchParams)).catch(() => [])
    : [];
  const doneToday = stops.filter((stop) => stop.status === "completed").length;
  return NextResponse.json({ nearby, doneToday, stops: stops.map((stop) => ({ id: stop.id, leadId: stop.lead_id, order: stop.stop_order, status: stop.status, reasonCode: stop.reason_code, handedToOwner: stop.handed_to_owner, name: stop.business_permit_leads?.business_name || "영업 매장", address: stop.business_permit_leads?.address || "",
    ...(typeof stop.business_permit_leads?.latitude === "number" && typeof stop.business_permit_leads?.longitude === "number" ? { lat: stop.business_permit_leads.latitude, lng: stop.business_permit_leads.longitude } : {}) })) });
}

export async function POST(request: NextRequest) {
  const auth = await scope(request);
  if (!auth.ok || !auth.companyId || !auth.customerSession?.companyMemberId) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  if (!isFeatureEnabled("DRIVER_SALES_STOPS", auth.companyId)) return NextResponse.json({ message: "기능이 열리지 않았습니다." }, { status: 404 });
  const body = await request.json().catch(() => null) as { stopId?: string; leadId?: string; outcome?: "completed" | "closed" | "moved_or_closed" | "refused" | "no_time"; handedToOwner?: boolean; latitude?: unknown; longitude?: unknown } | null;
  const temporaryDate = await temporaryTodayFilter(auth.companyId, auth.customerSession.userId);
  // 12/15: 근처 목록에서 바로 [넣고 옴] — 오늘 이 기사의 영업 정류장 한 줄을 만들고 아래 같은 기록 흐름을 탄다.
  if (body && !body.stopId && typeof body.leadId === "string" && /^[0-9a-f-]{36}$/i.test(body.leadId) && body.outcome && !temporaryDate) {
    const q = encodeURIComponent, memberId = auth.customerSession.companyMemberId, today = koreaToday();
    const [lead] = await supabaseRequest<Array<{ id: string }>>(`business_permit_leads?select=id&${salesEligibleLeadFilter(auth.companyId)}&id=eq.${q(body.leadId)}&limit=1`);
    if (!lead) return NextResponse.json({ message: "넣을 수 없는 매장입니다." }, { status: 404 });
    const mine = await supabaseRequest<Array<{ id: string; lead_id: string | null; stop_order: number }>>(`delivery_route_stops?select=id,lead_id,stop_order&company_id=eq.${q(auth.companyId)}&route_date=eq.${today}&driver_member_id=eq.${q(memberId)}&order=stop_order.desc&limit=1000`);
    const existing = mine.find((row) => row.lead_id === lead.id);
    if (existing) body.stopId = existing.id;
    else {
      const [created] = await supabaseRequest<Array<{ id: string }>>("delivery_route_stops", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify([{
        company_id: auth.companyId, route_date: today, driver_member_id: memberId, driver_name_snapshot: (auth.customerSession.name || "직원").slice(0, 100),
        stop_order: (mine[0]?.stop_order ?? 0) + 1, stop_type: "sales", lead_id: lead.id, source: "manual",
      }]) });
      body.stopId = created?.id;
    }
  }
  if (!body?.stopId || !/^[0-9a-f-]{36}$/i.test(body.stopId) || !body.outcome) return NextResponse.json({ message: "처리 값을 확인해 주세요." }, { status: 400 });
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

// 12/27 대표: "내가 고른 매장으로 동선". 고른 매장을 내 위치에서 가까운 순으로 정렬해 오늘 내 영업 정류장(planned)으로 저장한다.
// 지우지 않는다: 관리자가 PC "영업 코스"로 보낸 정류장도 같은 표(stop_type=sales)라, 이미 오늘 목록에 있는 매장은 건너뛰고 새 매장만 뒤에 붙인다.
// 실제 방문 순서는 휴대폰 [가는 길]이 그때 내 위치에서 다시 계산한다.
export async function PUT(request: NextRequest) {
  const auth = await scope(request);
  if (!auth.ok || !auth.companyId || !auth.customerSession?.companyMemberId) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  if (!isFeatureEnabled("DRIVER_SALES_STOPS", auth.companyId)) return NextResponse.json({ message: "기능이 열리지 않았습니다." }, { status: 404 });
  if (await temporaryTodayFilter(auth.companyId, auth.customerSession.userId)) return NextResponse.json({ message: "임시 접속에서는 동선을 만들 수 없습니다." }, { status: 403 });
  const body = await request.json().catch(() => null) as { leadIds?: unknown; latitude?: unknown; longitude?: unknown } | null;
  const leadIds = Array.from(new Set((Array.isArray(body?.leadIds) ? body.leadIds : []).filter((id): id is string => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)))).slice(0, SALES_VISIT_PLAN_MAX);
  if (!leadIds.length) return NextResponse.json({ message: "동선에 넣을 매장을 골라 주세요." }, { status: 400 });
  const lat = coord(body?.latitude, 32, 39.5), lng = coord(body?.longitude, 124, 132.5);
  const q = encodeURIComponent, memberId = auth.customerSession.companyMemberId, today = koreaToday();
  const [leads, mine] = await Promise.all([
    supabaseRequest<Array<{ id: string; latitude: number | string | null; longitude: number | string | null }>>(`business_permit_leads?select=id,latitude,longitude&${salesEligibleLeadFilter(auth.companyId)}&id=in.(${leadIds.join(",")})&limit=${SALES_VISIT_PLAN_MAX}`),
    supabaseRequest<Array<{ id: string; lead_id: string | null; stop_order: number; status: string }>>(`delivery_route_stops?select=id,lead_id,stop_order,status&company_id=eq.${q(auth.companyId)}&route_date=eq.${today}&driver_member_id=eq.${q(memberId)}&order=stop_order.desc&limit=1000`)
  ]);
  const todayLeadIds = new Set(mine.map((row) => row.lead_id));
  const ordered = orderSalesVisitPlan(leads.filter((lead) => !todayLeadIds.has(lead.id)).map((lead) => ({ id: lead.id, lat: Number(lead.latitude), lng: Number(lead.longitude) })), lat !== null && lng !== null ? { lat, lng } : undefined);
  const alreadyPlanned = leads.filter((lead) => todayLeadIds.has(lead.id)).length;
  if (!ordered.length) return NextResponse.json({ alreadyPlanned, count: 0, ok: true, skipped: leadIds.length });
  const baseOrder = Math.max(0, ...mine.map((row) => row.stop_order));
  await supabaseRequest("delivery_route_stops", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(ordered.map((id, index) => ({
    company_id: auth.companyId, route_date: today, driver_member_id: memberId, driver_name_snapshot: (auth.customerSession!.name || "직원").slice(0, 100),
    stop_order: baseOrder + index + 1, stop_type: "sales", lead_id: id, source: "manual"
  }))) });
  return NextResponse.json({ alreadyPlanned, count: ordered.length, ok: true, skipped: leadIds.length - ordered.length - alreadyPlanned });
}
