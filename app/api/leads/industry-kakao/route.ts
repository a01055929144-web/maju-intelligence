import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { runLeadIndustryBatch, type LeadIndustryMode } from "@/lib/lead-industry-kakao";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function checkScope(request: NextRequest) {
  const auth = await getRequestAuthScope(request);
  if (!auth.ok) return { error: NextResponse.json({ message: "Unauthorized" }, { status: 401 }) };
  if (!scopeHasCapability(auth, "manage_customers")) return { error: NextResponse.json({ message: "리드 업종을 바꿀 권한이 없습니다." }, { status: 403 }) };
  if (!isFeatureEnabled("LEAD_KAKAO_INDUSTRY", auth.companyId)) return { error: NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404 }) };
  return { auth };
}

/** 화면에서 버튼을 보여 줄지 확인용. */
export async function GET(request: NextRequest) {
  const checked = await checkScope(request);
  if ("error" in checked) return NextResponse.json({ enabled: false }, { status: 200 });
  return NextResponse.json({ enabled: true });
}

/** 한 번에 한 묶음씩 처리한다. 화면이 nextCursor로 이어서 부른다. apply=false면 바꾸지 않고 건수·예시만. */
export async function POST(request: NextRequest) {
  const checked = await checkScope(request);
  if ("error" in checked) return checked.error;
  const body = (await request.json().catch(() => null)) as { mode?: unknown; cursor?: unknown; apply?: unknown } | null;
  const mode = body?.mode === "reclassify" || body?.mode === "kakao_match" ? (body.mode as LeadIndustryMode) : null;
  if (!mode) return NextResponse.json({ message: "mode는 reclassify 또는 kakao_match입니다." }, { status: 400 });
  const cursor = typeof body?.cursor === "string" && body.cursor ? body.cursor : null;
  if (cursor && !UUID.test(cursor)) return NextResponse.json({ message: "cursor를 확인해 주세요." }, { status: 400 });
  try {
    const result = await runLeadIndustryBatch({ companyId: checked.auth.companyId!, mode, cursor, apply: body?.apply === true });
    return NextResponse.json(result);
  } catch (error) {
    console.error("lead industry batch failed", { mode, errorName: error instanceof Error ? error.name : "UnknownError" });
    return NextResponse.json({ message: "업종 보정에 실패했습니다. 잠시 뒤 다시 시도해 주세요." }, { status: 500 });
  }
}
