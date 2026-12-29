import { NextRequest, NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/auth";
import { supabaseRequest } from "@/lib/store/00-core";
import { referenceSwitchCounts, type FeatureSwitchGroup } from "@/lib/feature-profiles";
import { readFeatureProfileSnapshot, refreshFeatureProfiles } from "@/lib/feature-profiles-runtime";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GROUPS: readonly FeatureSwitchGroup[] = ["sales", "pricing", "store", "delivery", "admin", "money"];

type Row = { company_id: string; groups: FeatureSwitchGroup[]; is_reference: boolean; money_approved_note: string | null; updated_by: string | null; updated_at: string };

/** 12/28 대표 "고객사 범위·관리는 관리자 페이지에서": 회사별 기능 묶음 읽기. MAJU 관리자만. */
export async function GET(request: NextRequest) {
  const session = await requireAdminSession();
  if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  const companyId = request.nextUrl.searchParams.get("companyId") || "";
  if (!UUID.test(companyId)) return NextResponse.json({ message: "회사를 확인해 주세요." }, { status: 400 });
  try {
    const [rows, snapshot] = await Promise.all([
      supabaseRequest<Row[]>(`company_feature_profiles?select=company_id,groups,is_reference,money_approved_note,updated_by,updated_at&company_id=eq.${companyId}&limit=1`),
      readFeatureProfileSnapshot()
    ]);
    const row = rows[0];
    return NextResponse.json({
      groups: row?.groups || [], isReference: row?.is_reference === true, moneyNote: row?.money_approved_note || "",
      updatedBy: row?.updated_by || null, updatedAt: row?.updated_at || null,
      referenceCompanyId: snapshot.reference || null,
      referenceCounts: snapshot.reference ? referenceSwitchCounts(process.env, snapshot.reference) : null
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ message: "기능 범위 표가 아직 없습니다(운영 DB 적용 전).", unavailable: true }, { status: 503 });
  }
}

/** 저장 → 감사 로그 → 이 서버 즉시 반영(다른 서버는 1분 안에). 돈 묶음은 대표 승인 메모 필수. */
export async function POST(request: NextRequest) {
  const session = await requireAdminSession();
  if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as { companyId?: string; groups?: unknown; isReference?: unknown; moneyNote?: unknown } | null;
  const companyId = body?.companyId || "";
  const groups = Array.isArray(body?.groups) ? Array.from(new Set(body.groups.filter((group): group is FeatureSwitchGroup => GROUPS.includes(group as FeatureSwitchGroup)))) : null;
  const isReference = body?.isReference === true;
  const moneyNote = typeof body?.moneyNote === "string" ? body.moneyNote.trim().slice(0, 200) : "";
  if (!UUID.test(companyId) || !groups) return NextResponse.json({ message: "회사와 묶음을 확인해 주세요." }, { status: 400 });
  if (isReference && groups.length) return NextResponse.json({ message: "기준 회사는 묶음을 물려받지 않습니다. 묶음을 모두 끄고 지정해 주세요." }, { status: 400 });
  if (groups.includes("money") && !moneyNote) return NextResponse.json({ message: "돈 기능은 대표 승인 메모가 있어야 켤 수 있습니다." }, { status: 400 });
  try {
    // 12/28 장애: 새 고객사 카드에서 기준 회사를 체크해 제이에스리테일 기준이 풀리고, 다시 체크를 풀어 기준 회사가 없어짐
    // → 모든 고객사의 묶음이 꺼짐. 다른 회사가 기준이면 바꾸지 않는다(기존 기준 회사 카드에서 먼저 해제).
    if (isReference) {
      const others = await supabaseRequest<Array<{ company_id: string }>>(`company_feature_profiles?select=company_id&is_reference=eq.true&company_id=neq.${companyId}&limit=1`);
      if (others.length) return NextResponse.json({ message: "이미 다른 회사가 기준 회사입니다. 그 회사 카드에서 먼저 해제해 주세요." }, { status: 409 });
    }
    const [saved] = await supabaseRequest<Row[]>("company_feature_profiles?on_conflict=company_id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify([{ company_id: companyId, groups, is_reference: isReference, money_approved_note: groups.includes("money") ? moneyNote : null, updated_by: session.name, updated_at: new Date().toISOString() }])
    });
    await supabaseRequest("admin_audit_logs", { method: "POST", body: JSON.stringify([{ company_id: companyId, action: "company_feature_profile_changed", target_type: "company_feature_profile", target_id: companyId,
      metadata: { actorName: session.name, groups, isReference, money: groups.includes("money") } }]) }).catch(() => undefined);
    const expanded = await refreshFeatureProfiles();
    return NextResponse.json({ ok: true, groups: saved?.groups || groups, isReference, expandedSwitches: expanded });
  } catch (error) {
    console.error("company feature profile save failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ message: "저장하지 못했습니다. 운영 DB 적용 여부를 확인해 주세요." }, { status: 500 });
  }
}
