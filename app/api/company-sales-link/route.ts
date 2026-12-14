import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope } from "@/lib/auth";
import { CompanySalesSlugError, saveCompanySalesSlug } from "@/lib/pricing/company-sales-link";

export const dynamic = "force-dynamic";

/** 회사 짧은 영업 링크 이름 저장(대표·관리자만). */
export async function PUT(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { companyId?: string; slug?: unknown } | null;
  const scope = await getRequestAuthScope(request, body?.companyId);
  if (!scope.ok || !scope.companyId) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  if (scope.role !== "admin" && scope.customerSession?.workspaceRole !== "owner")
    return NextResponse.json({ message: "영업 링크 이름은 대표만 바꿀 수 있습니다." }, { status: 403 });
  try {
    const slug = await saveCompanySalesSlug(scope.companyId, body?.slug ?? null);
    return NextResponse.json({ slug }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof CompanySalesSlugError) return NextResponse.json({ message: error.message }, { status: error.status });
    return NextResponse.json({ message: "영업 링크 이름을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요." }, { status: 500 });
  }
}
