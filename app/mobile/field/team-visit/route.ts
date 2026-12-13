import { NextRequest, NextResponse } from "next/server";
import { customerHasCapability } from "@/lib/auth";
import { fieldRecordGuard, fieldRecordReply as reply } from "@/lib/field-records/guard";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 같은 회사의 다른 직원이 오늘 이 리드를 방문했는지만 알린다. */
export async function GET(request: NextRequest) {
  const auth = await fieldRecordGuard(request);
  if ("error" in auth) return auth.error;
  if (!isFeatureEnabled("FIELD_CONTACT_V1", auth.companyId)) return reply(404, "현장 컨택 기능이 아직 열리지 않았습니다.");
  if (!customerHasCapability(auth.session, "capture_field_updates") || auth.session.workspaceRole === "temporary")
    return reply(403, "현장 기록 권한이 없습니다.");
  const leadId = request.nextUrl.searchParams.get("leadId") ?? "";
  if (!UUID.test(leadId)) return reply(400, "대상 매장을 확인해 주세요.");
  const today = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  try {
    const rows = await supabaseRequest<Array<{ captured_at: string }>>(
      `field_records?select=captured_at&company_id=eq.${encodeURIComponent(auth.companyId)}` +
      `&lead_id=eq.${encodeURIComponent(leadId)}&actor_user_id=neq.${encodeURIComponent(auth.session.userId!)}` +
      `&kind=eq.visit&photo_count=gt.0&captured_at=gte.${encodeURIComponent(`${today}T00:00:00+09:00`)}` +
      "&order=captured_at.desc&limit=1"
    );
    return NextResponse.json({ capturedAt: rows[0]?.captured_at ?? null }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return reply(503, "방문 기록을 불러오지 못했습니다.");
  }
}
