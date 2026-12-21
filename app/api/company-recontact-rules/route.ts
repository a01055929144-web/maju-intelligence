import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";
import { validRecontactRules } from "@/domains/lead/recontact-rule";

async function scope(request: NextRequest, write: boolean) {
  const auth = await getRequestAuthScope(request);
  if (!auth.ok) return { error: NextResponse.json({ message: "로그인이 필요합니다." }, { status: 401 }) };
  if (!auth.companyId || !isFeatureEnabled("COMPANY_RECONTACT_RULES", auth.companyId))
    return { error: NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404 }) };
  if (!(write ? scopeHasCapability(auth, "manage_company")
    : scopeHasCapability(auth, "manage_customers") || scopeHasCapability(auth, "manage_company")))
    return { error: NextResponse.json({ message: "권한이 없습니다." }, { status: 403 }) };
  return { companyId: auth.companyId };
}

export async function GET(request: NextRequest) {
  const auth = await scope(request, false);
  if ("error" in auth) return auth.error;
  const rows = await supabaseRequest<Array<{ result_key: string; days: number }>>(
    `company_recontact_rules?company_id=eq.${encodeURIComponent(auth.companyId!)}&select=result_key,days`);
  return NextResponse.json({ rules: Object.fromEntries(rows.map(row => [row.result_key, row.days])) });
}

export async function PUT(request: NextRequest) {
  const auth = await scope(request, true);
  if ("error" in auth) return auth.error;
  const body = await request.json().catch(() => null) as { rules?: unknown } | null;
  if (!validRecontactRules(body?.rules)) return NextResponse.json({ message: "결과별 일수는 0~365로 입력해 주세요." }, { status: 400 });
  const companyId = auth.companyId!;
  // 원자적 전체 교체는 별도 RPC가 필요하다. 현재는 단일 결과만 저장한다.
  const entries = Object.entries(body.rules);
  if (entries.length !== 1) return NextResponse.json({ message: "결과를 하나씩 저장해 주세요." }, { status: 400 });
  const [resultKey, days] = entries[0];
  await supabaseRequest(`company_recontact_rules?on_conflict=company_id,result_key`, { method: "POST", headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ company_id: companyId, result_key: resultKey, days, updated_at: new Date().toISOString() }) });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  const auth = await scope(request, true);
  if ("error" in auth) return auth.error;
  const resultKey = request.nextUrl.searchParams.get("resultKey") || "";
  if (!validRecontactRules({ [resultKey]: 0 })) return NextResponse.json({ message: "결과를 확인해 주세요." }, { status: 400 });
  await supabaseRequest(`company_recontact_rules?company_id=eq.${encodeURIComponent(auth.companyId!)}&result_key=eq.${encodeURIComponent(resultKey)}`, { method: "DELETE" });
  return NextResponse.json({ ok: true });
}
