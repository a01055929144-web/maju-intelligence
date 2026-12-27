import { NextResponse } from "next/server";
import { salesDropRedirectTarget } from "@/application/analytics/drop-funnel";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" };

/** 회사 짧은 영업 링크 /c/<이름> → 회사 영업 링크와 같은 곳(기본 단가표 공개 링크)으로. */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  try {
    const { companyIdBySalesSlug, resolveCompanySalesLink } = await import("@/lib/pricing/company-sales-link");
    const companyId = await companyIdBySalesSlug(slug);
    const target = companyId ? await resolveCompanySalesLink(companyId) : null;
    if (target && companyId) {
      const destination = await salesDropRedirectTarget(companyId, request, target);
      return NextResponse.redirect(destination, { status: 302, headers });
    }
  } catch { /* 아래 안내로 */ }
  return new NextResponse("사용할 수 없는 영업 링크입니다. 발행 회사에 새 링크를 요청해 주세요.", { status: 404, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
}
