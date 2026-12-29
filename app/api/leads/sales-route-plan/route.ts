import { NextRequest, NextResponse } from "next/server";
import { parseLeadRegion } from "@/domains/lead/map-filters";
import { haversineMeters } from "@/domains/route/distance";
import { MAX_PLAN_VISITS, nearestTo, orderVisits, pickNearestChain, totalMeters } from "@/domains/route/sales-visit-order";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";
import { SALES_REVISIT_DAYS, salesEligibleLeadFilter } from "@/lib/route/sales-lead-filter";

export const dynamic = "force-dynamic";

/**
 * 영업 단가표 돌리기 동선 만들기(2026-12-14 대표: 동을 쪼개 하루 한 구역, 기사가 휴대폰을 켜면 들를 곳을 순서대로).
 * 고른 동의 리드(기거래 매장·제외·거절 빼고, 최근 14일 안에 이미 넣은 곳 빼고)를 가까운 순으로 이어
 * 그 날짜·그 직원의 "가는 길 영업"(delivery_route_stops, stop_type=sales)으로 보낸다. ROUTE_SALES_STOPS 회사만.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const q = encodeURIComponent;
const quoted = (value: string) => encodeURIComponent(JSON.stringify(value));
const REVISIT_DAYS = SALES_REVISIT_DAYS;
const kstDay = (offset: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date(Date.now() + offset * 86_400_000));
const eligible = salesEligibleLeadFilter;

type LeadRow = { id: string; business_name: string; address: string | null; administrative_area: string | null; administrative_subarea: string | null; administrative_dong?: string | null; latitude: number | null; longitude: number | null; industry_primary?: string | null };

async function measuredRows<T>(segment: string, operation: () => Promise<T[]>, context: Record<string, number> = {}) {
  const startedAt = performance.now();
  try {
    const rows = await operation();
    console.info("[sales-route-plan]", JSON.stringify({ segment, durationMs: Math.round(performance.now() - startedAt), rows: rows.length, ...context }));
    return rows;
  } catch (error) {
    console.info("[sales-route-plan]", JSON.stringify({ segment, durationMs: Math.round(performance.now() - startedAt), rows: 0, failed: 1, ...context }));
    throw error;
  }
}

async function measuredLeadPage(operation: () => Promise<LeadRow[]>, offset: number) {
  const startedAt = performance.now();
  try {
    const rows = await operation();
    const durationMs = Math.round(performance.now() - startedAt);
    if (durationMs >= 1000) console.info("[sales-route-plan]", JSON.stringify({ segment: "slow_lead_page", durationMs, rows: rows.length, offset }));
    return { durationMs, rows };
  } catch (error) {
    console.info("[sales-route-plan]", JSON.stringify({ segment: "lead_page_failed", durationMs: Math.round(performance.now() - startedAt), rows: 0, offset }));
    throw error;
  }
}

async function guard(request: NextRequest) {
  const scope = await getRequestAuthScope(request);
  if (!scope.ok || !scope.companyId) return { error: NextResponse.json({ message: "Unauthorized" }, { status: 401 }) };
  if (!scopeHasCapability(scope, "manage_sales")) return { error: NextResponse.json({ message: "권한이 없습니다." }, { status: 403 }) };
  if (!isFeatureEnabled("ROUTE_SALES_STOPS", scope.companyId)) return { error: NextResponse.json({ enabled: false, message: "사용할 수 없는 기능입니다." }, { status: 404 }) };
  return { companyId: scope.companyId };
}

async function pagedLeads(companyId: string, select: string, extra = "", diagnostics = false) {
  // 12/15: 리드 1만 7천 곳을 1000개씩 차례로 받으면 10초 제한을 넘는다(운영 시간 초과). 6쪽씩 동시에 받는다.
  const rows: LeadRow[] = [];
  const pageSize = 1000;
  for (let start = 0; start < 30_000; start += pageSize * 6) {
    const offsets = Array.from({ length: 6 }, (_, i) => start + i * pageSize).filter((offset) => offset < 30_000);
    let pages: LeadRow[][];
    if (diagnostics) {
      const waveStartedAt = performance.now();
      console.info("[sales-route-plan]", JSON.stringify({ segment: "lead_wave_start", offset: start, pages: offsets.length }));
      const measuredPages = await Promise.all(offsets.map((offset) => measuredLeadPage(() =>
        supabaseRequest<LeadRow[]>(`business_permit_leads?select=${select}&${eligible(companyId)}${extra}&order=id.asc&limit=${pageSize}&offset=${offset}`), offset)));
      pages = measuredPages.map((page) => page.rows);
      console.info("[sales-route-plan]", JSON.stringify({ segment: "lead_wave", durationMs: Math.round(performance.now() - waveStartedAt), maxPageMs: Math.max(...measuredPages.map((page) => page.durationMs)), rows: pages.reduce((total, page) => total + page.length, 0), offset: start, pages: offsets.length }));
    } else {
      pages = await Promise.all(offsets.map((offset) =>
        supabaseRequest<LeadRow[]>(`business_permit_leads?select=${select}&${eligible(companyId)}${extra}&order=id.asc&limit=${pageSize}&offset=${offset}`)));
    }
    // 짧은 쪽이 나오면 거기가 끝이다(그 뒤 쪽은 비어 있어야 정상).
    const lastIndex = pages.findIndex((page) => page.length < pageSize);
    for (const page of lastIndex === -1 ? pages : pages.slice(0, lastIndex + 1)) rows.push(...page);
    if (lastIndex !== -1) break;
  }
  return rows;
}

/** 화면 준비: 보낼 직원 목록, 구·동별 리드 수(좌표가 있는 곳만). */
export async function GET(request: NextRequest) {
  const checked = await guard(request);
  if ("error" in checked) return checked.error;
  try {
    if (request.nextUrl.searchParams.has("capability")) return NextResponse.json({ enabled: true });
    const monthStart = `${kstDay(0).slice(0, 8)}01`;
    const [members, leads, salesDone, deliveryNotes] = await Promise.all([
      measuredRows("members", () => supabaseRequest<Array<{ id: string; app_users: { name: string | null } | null }>>(`company_members?select=id,app_users(name)&company_id=eq.${q(checked.companyId)}&status=eq.active&order=created_at.asc`)),
      request.nextUrl.searchParams.has("mapSelection") ? [] : pagedLeads(checked.companyId, "administrative_area,administrative_subarea", "&latitude=not.is.null", true),
      // 12/15 대표: 직원별로 한 달에 몇 곳 넣는지, 배송이 적은 날 더 돌 수 있는지 보려고 이번 달 넣고 옴·배송 완료를 함께 센다.
      measuredRows("monthly_sales", () => supabaseRequest<Array<{ driver_name_snapshot: string | null; route_date: string }>>(`delivery_route_stops?select=driver_name_snapshot,route_date&company_id=eq.${q(checked.companyId)}&stop_type=eq.sales&status=eq.completed&route_date=gte.${monthStart}&limit=20000`)).catch(() => []),
      measuredRows("monthly_delivery", () => supabaseRequest<Array<{ created_by_name: string | null; created_at: string }>>(`customer_notes?select=created_by_name,created_at&company_id=eq.${q(checked.companyId)}&note_type=eq.delivery&created_at=gte.${monthStart}T00:00:00%2B09:00&limit=20000`)).catch(() => [])
    ]);
    const stats = new Map<string, { flyers: number; flyerDays: Set<string>; deliveries: number; deliveryDays: Set<string> }>();
    const bucket = (name: string | null) => { const key = (name || "이름 없음").trim(); if (!stats.has(key)) stats.set(key, { flyers: 0, flyerDays: new Set(), deliveries: 0, deliveryDays: new Set() }); return stats.get(key)!; };
    for (const row of salesDone) { const b = bucket(row.driver_name_snapshot); b.flyers += 1; b.flyerDays.add(row.route_date); }
    for (const row of deliveryNotes) { const b = bucket(row.created_by_name); b.deliveries += 1; b.deliveryDays.add(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date(row.created_at))); }
    const monthStats = Array.from(stats, ([name, b]) => {
      const days = new Set(Array.from(b.flyerDays).concat(Array.from(b.deliveryDays))).size || 1;
      return { name, flyers: b.flyers, deliveries: b.deliveries, days, flyersPerDay: Math.round((b.flyers / days) * 10) / 10, deliveriesPerDay: Math.round((b.deliveries / days) * 10) / 10 };
    }).sort((a, b) => b.flyers - a.flyers);
    const counts = new Map<string, number>();
    for (const lead of leads) {
      const key = `${lead.administrative_area || "지역 미상"}|${lead.administrative_subarea || "동 미상"}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return NextResponse.json({
      enabled: true,
      members: members.map((m) => ({ id: m.id, name: m.app_users?.name || "이름 없음" })),
      monthStats,
      areas: Array.from(counts, ([key, count]) => { const [area, dong] = key.split("|"); return { area, dong, count }; })
        .sort((a, b) => a.area.localeCompare(b.area, "ko") || a.dong.localeCompare(b.dong, "ko"))
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ message: "리드를 불러오지 못했습니다." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const checked = await guard(request);
  if ("error" in checked) return checked.error;
  const body = await request.json().catch(() => null) as { action?: string; area?: string; dongs?: unknown; industries?: unknown; limit?: unknown; date?: string; memberId?: string; leadIds?: unknown; mapLeadIds?: unknown } | null;
  try {
    if (body?.action === "preview") {
      const dongs = Array.isArray(body.dongs) ? body.dongs.filter((d): d is string => typeof d === "string" && d.length <= 40).slice(0, 20) : [];
      const area = typeof body.area === "string" ? body.area.slice(0, 40) : "";
      const limit = Math.min(MAX_PLAN_VISITS, Math.max(1, Number(body.limit) || 10));
      // 업종 고르기(2026-12-15): 비우면 전체. 표준 업종 이름만 받는다.
      const industries = Array.isArray(body.industries) ? body.industries.filter((d): d is string => typeof d === "string" && d.length <= 40).slice(0, 20) : [];
      const industryFilter = industries.length ? `&industry_primary=in.(${industries.map(quoted).join(",")})` : "";
      if (!area || !dongs.length) return NextResponse.json({ message: "구와 동을 골라 주세요." }, { status: 400 });
      const fromMap = body.mapLeadIds !== undefined;
      const ids = new Set(Array.isArray(body.mapLeadIds) ? body.mapLeadIds.filter((id): id is string => typeof id === "string" && UUID.test(id)) : []);
      if (fromMap && (dongs.length !== 1 || !ids.size)) {
        return NextResponse.json({ message: "지도에서 한 동의 리드를 선택해 주세요." }, { status: 400 });
      }
      const regionFilter = fromMap
        ? `&administrative_dong=eq.${quoted(dongs[0])}`
        : `&administrative_area=eq.${quoted(area)}&administrative_subarea=in.(${dongs.map(quoted).join(",")})`;
      const [candidates, recent] = await Promise.all([
        pagedLeads(checked.companyId, `id,business_name,address,administrative_area,administrative_subarea,latitude,longitude,industry_primary${fromMap ? ",administrative_dong" : ""}`,
          `&latitude=not.is.null&longitude=not.is.null${regionFilter}${industryFilter}`),
        supabaseRequest<Array<{ lead_id: string | null }>>(`delivery_route_stops?select=lead_id&company_id=eq.${q(checked.companyId)}&stop_type=eq.sales&route_date=gte.${kstDay(-(REVISIT_DAYS - 1))}&limit=5000`)
      ]);
      // 지도에서 고른 ID를 세션 회사의 영업 가능 후보 안에서만 다시 확인한다.
      const leads = fromMap ? candidates.filter((lead) => ids.has(lead.id)
        && lead.administrative_dong === dongs[0] && parseLeadRegion(lead.address || undefined).sigungu === area) : candidates;
      const skip = new Set(recent.map((r) => r.lead_id).filter(Boolean));
      const fresh = leads.filter((lead) => !skip.has(lead.id));
      const byId = new Map(fresh.map((lead) => [lead.id, lead]));
      // 2026-12-15 대표: PC에서 우선으로 지정(★ 관심 리드)한 곳을 먼저 넣고 먼저 간다. 나머지는 그 근처로 채운다.
      const favorites = await supabaseRequest<Array<{ lead_id: string }>>(`company_lead_favorites?company_id=eq.${q(checked.companyId)}&select=lead_id&limit=5000`).catch(() => []);
      const starred = new Set(favorites.map((row) => row.lead_id));
      const point = (lead: LeadRow) => ({ id: lead.id, lat: lead.latitude as number, lng: lead.longitude as number });
      const priority = orderVisits(fresh.filter((lead) => starred.has(lead.id)).slice(0, limit).map(point));
      const others = fresh.filter((lead) => !starred.has(lead.id)).map(point);
      const lastPriority = priority[priority.length - 1];
      const fill = lastPriority ? nearestTo(others, lastPriority, limit - priority.length) : pickNearestChain(others, limit);
      const rest = orderVisits(fill, lastPriority);
      const ordered = [...priority, ...rest.map((visit, index) => ({ ...visit, order: priority.length + index + 1,
        ...(index === 0 && lastPriority ? { fromPrevMeters: Math.round(haversineMeters(lastPriority.lat, lastPriority.lng, visit.lat, visit.lng)), sameSpotAsPrev: false } : {}) }))];
      return NextResponse.json({
        available: fresh.length, skippedRecent: leads.length - fresh.length, totalMeters: totalMeters(ordered),
        visits: ordered.map((v) => ({ leadId: v.id, order: v.order, name: byId.get(v.id)?.business_name ?? "", address: byId.get(v.id)?.address ?? "",
          dong: fromMap ? dongs[0] : byId.get(v.id)?.administrative_subarea ?? "", industry: byId.get(v.id)?.industry_primary ?? "", lat: v.lat, lng: v.lng, priority: starred.has(v.id),
          fromPrevMeters: v.fromPrevMeters, sameSpotAsPrev: v.sameSpotAsPrev }))
      });
    }
    if (body?.action === "create") {
      const leadIds = Array.isArray(body.leadIds) ? body.leadIds.filter((id): id is string => typeof id === "string" && UUID.test(id)) : [];
      const date = body.date === "tomorrow" ? kstDay(1) : body.date === "today" ? kstDay(0) : "";
      if (!date || !UUID.test(body.memberId ?? "") || !leadIds.length || leadIds.length > MAX_PLAN_VISITS) return NextResponse.json({ message: "날짜·직원·매장을 확인해 주세요." }, { status: 400 });
      const [member] = await supabaseRequest<Array<{ id: string; app_users: { name: string | null } | null }>>(`company_members?select=id,app_users(name)&company_id=eq.${q(checked.companyId)}&id=eq.${q(body.memberId!)}&status=eq.active&limit=1`);
      if (!member) return NextResponse.json({ message: "보낼 직원을 찾지 못했습니다." }, { status: 404 });
      const owned = await supabaseRequest<Array<{ id: string }>>(`business_permit_leads?select=id&company_id=eq.${q(checked.companyId)}&id=in.(${leadIds.join(",")})`);
      const ownedIds = new Set(owned.map((row) => row.id));
      const existing = await supabaseRequest<Array<{ lead_id: string | null; stop_order: number }>>(
        `delivery_route_stops?select=lead_id,stop_order&company_id=eq.${q(checked.companyId)}&route_date=eq.${date}&driver_member_id=eq.${q(member.id)}&order=stop_order.desc&limit=1000`);
      const already = new Set(existing.map((row) => row.lead_id).filter(Boolean));
      let next = (existing[0]?.stop_order ?? 0) + 1;
      const rows = leadIds.filter((id) => ownedIds.has(id) && !already.has(id)).map((leadId) => ({
        company_id: checked.companyId, route_date: date, driver_member_id: member.id, driver_name_snapshot: (member.app_users?.name || "직원").slice(0, 100),
        stop_order: next++, stop_type: "sales", lead_id: leadId, source: "manual"
      }));
      if (rows.length) await supabaseRequest("delivery_route_stops", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(rows) });
      return NextResponse.json({ ok: true, added: rows.length, skipped: leadIds.length - rows.length, date });
    }
    return NextResponse.json({ message: "요청을 확인해 주세요." }, { status: 400 });
  } catch {
    return NextResponse.json({ message: "동선을 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요." }, { status: 503 });
  }
}
