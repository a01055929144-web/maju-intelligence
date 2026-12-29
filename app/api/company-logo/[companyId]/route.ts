import { NextResponse } from "next/server";
import { isId } from "@/domains/pricing/document";
import { readCompanyLogo } from "@/lib/company-profile-store";

export const dynamic = "force-dynamic";

/** 회사 로고 이미지(공개 브랜딩). 같은 주소에서 내려 PNG 저장·인쇄에도 그대로 쓴다. */
export async function GET(_request: Request, { params }: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await params;
  const logo = isId(companyId) ? await readCompanyLogo(companyId).catch(() => null) : null;
  if (!logo) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return new NextResponse(logo.bytes, { headers: { "Content-Type": logo.contentType, "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" } });
}
