import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { checkSyncDailyCap, recordSyncCall } from "@/lib/sync-daily-cap";
import { supabaseRequest } from "@/lib/store/00-core";
import { parseStoreAreaSqm } from "@/domains/lead/store-area";

export const dynamic = "force-dynamic";

type Body = { companyId?: string; batchSize?: number; cursor?: string; apply?: boolean };
type LeadRow = { id: string };
type SourceRow = { lead_id: string; raw_payload: Record<string, unknown> | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  if (!(await getAdminSession())) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as Body | null;
  const companyId = body?.companyId || "";
  if (!UUID.test(companyId) || (body?.cursor && !UUID.test(body.cursor))) {
    return NextResponse.json({ message: "유효한 companyId와 cursor가 필요합니다." }, { status: 400 });
  }

  const cap = checkSyncDailyCap(companyId, "gov");
  if (!cap.allowed) {
    return NextResponse.json({ message: "오늘 공공데이터 작업 상한에 도달했습니다.", callsToday: cap.callsToday }, { status: 429 });
  }

  const batchSize = Math.min(100, Math.max(1, Math.trunc(body?.batchSize || 50)));
  const cursorFilter = body?.cursor ? `&id=gt.${encodeURIComponent(body.cursor)}` : "";
  recordSyncCall(companyId, "gov");

  try {
    const leads = await supabaseRequest<LeadRow[]>(
      `business_permit_leads?select=id&company_id=eq.${encodeURIComponent(companyId)}&store_area_sqm=is.null&merged_into_lead_id=is.null${cursorFilter}&order=id.asc&limit=${batchSize}`
    );
    const ids = leads.map((lead) => lead.id);
    const sources = ids.length ? await supabaseRequest<SourceRow[]>(
      `business_permit_lead_source_records?select=lead_id,raw_payload&company_id=eq.${encodeURIComponent(companyId)}&source=eq.gov_restaurant_api&lead_id=in.(${ids.join(",")})&order=last_seen_at.desc`
    ) : [];
    const areaByLead = new Map<string, number>();
    for (const source of sources) {
      const area = parseStoreAreaSqm(source.raw_payload?.storeAreaSqm);
      if (area !== undefined && !areaByLead.has(source.lead_id)) areaByLead.set(source.lead_id, area);
    }

    let filled = areaByLead.size;
    if (body?.apply) {
      const updated = await Promise.all(Array.from(areaByLead).map(([id, storeAreaSqm]) => supabaseRequest<LeadRow[]>(
        `business_permit_leads?select=id&company_id=eq.${encodeURIComponent(companyId)}&id=eq.${encodeURIComponent(id)}&store_area_sqm=is.null`,
        { method: "PATCH", body: JSON.stringify({ store_area_sqm: storeAreaSqm }) }
      )));
      filled = updated.reduce((total, rows) => total + rows.length, 0);
    }

    return NextResponse.json({
      dryRun: body?.apply !== true,
      read: leads.length,
      filled,
      noSource: leads.length - areaByLead.size,
      nextCursor: leads.length === batchSize ? leads.at(-1)?.id : null
    });
  } catch (error) {
    console.error("admin store area backfill failed", { errorName: error instanceof Error ? error.name : "UnknownError" });
    return NextResponse.json({ message: "면적 채우기 작업에 실패했습니다." }, { status: 500 });
  }
}
