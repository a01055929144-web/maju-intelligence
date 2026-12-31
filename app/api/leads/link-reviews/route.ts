import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import {
  leadLinkReviewsEnabled, LeadLinkReviewError, listLeadLinkReviews, resolveLeadLinkReview,
} from "@/lib/lead-link-reviews";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function authorize(request: NextRequest) {
  const scope = await getRequestAuthScope(request);
  if (!scope.ok || !scope.companyId) return { response: NextResponse.json({ message: "로그인이 필요합니다." }, { status: 401 }) };
  if (!scopeHasCapability(scope, "manage_sales")) return { response: NextResponse.json({ message: "영업 리드를 관리할 권한이 없습니다." }, { status: 403 }) };
  if (!leadLinkReviewsEnabled(scope.companyId)) return { response: NextResponse.json({ message: "찾을 수 없습니다." }, { status: 404 }) };
  return { scope };
}

export async function GET(request: NextRequest) {
  const auth = await authorize(request);
  if ("response" in auth) return auth.response;
  try {
    return NextResponse.json({ reviews: await listLeadLinkReviews(auth.scope.companyId) });
  } catch {
    return NextResponse.json({ message: "연결 확인 목록을 불러오지 못했습니다." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await authorize(request);
  if ("response" in auth) return auth.response;
  const body = await request.json().catch(() => null) as { leadId?: string; customerId?: string; leadIds?: string[]; candidateIds?: string[] } | null;
  const batch = body?.leadIds !== undefined || body?.candidateIds !== undefined;
  const selected = body?.leadIds;
  const candidates = body?.candidateIds;
  const validIds = (ids: unknown): ids is string[] => Array.isArray(ids) && ids.length > 0 && ids.length <= 200
    && ids.every(id => typeof id === "string" && UUID.test(id)) && new Set(ids.map(id => id.toLowerCase())).size === ids.length;
  if (!body || typeof body.customerId !== "string" || !UUID.test(body.customerId)
    || (batch ? body.leadId !== undefined || !validIds(selected) || !validIds(candidates)
      || selected.some(id => !candidates.includes(id)) : typeof body.leadId !== "string" || !UUID.test(body.leadId))) {
    return NextResponse.json({ message: "연결할 리드와 거래처를 확인해 주세요." }, { status: 400 });
  }
  try {
    const actor = {
      name: auth.scope.customerSession?.name || auth.scope.adminSession?.name || "관리자",
      userId: auth.scope.customerSession?.userId || auth.scope.adminSession?.userId,
    };
    if (batch && selected && candidates) {
      await resolveLeadLinkReview(auth.scope.companyId, selected, body.customerId, actor, candidates);
    } else {
      await resolveLeadLinkReview(auth.scope.companyId, body.leadId!, body.customerId, actor);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof LeadLinkReviewError) return NextResponse.json({ message: error.message }, { status: error.status });
    return NextResponse.json({ message: "리드 연결을 저장하지 못했습니다." }, { status: 500 });
  }
}
