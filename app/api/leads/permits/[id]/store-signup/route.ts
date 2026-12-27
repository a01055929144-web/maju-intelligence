import { NextRequest, NextResponse } from "next/server";
import { getCustomerOperationalName, getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { applyLeadStoreSignup, readLeadStoreSignup } from "@/lib/store/07-store-signup-profile";
import { signupLinkEnabled } from "@/lib/store/07-store-signup-link";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function guard(request: NextRequest, params: Promise<{ id: string }>) {
  const scope = await getRequestAuthScope(request);
  if (!scope.ok || !scope.companyId) return { error: NextResponse.json({ message: "로그인이 필요합니다." }, { status: 401 }) };
  if (!scopeHasCapability(scope, "manage_sales")) return { error: NextResponse.json({ message: "권한이 없습니다." }, { status: 403 }) };
  const { id } = await params;
  if (!ID.test(id) || !signupLinkEnabled(scope.companyId)) return { error: NextResponse.json({ signup: null }) };
  return { companyId: scope.companyId, id, scope };
}

/** 리드에 연결된 카카오 가입 매장 정보(없으면 signup:null). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await guard(request, params);
  if ("error" in access) return access.error;
  try {
    return NextResponse.json({ signup: await readLeadStoreSignup(access.companyId, access.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ message: "가입 매장 정보를 불러오지 못했습니다." }, { status: 503 });
  }
}

/** 고른 칸만 가입 정보로 리드에 반영. body {fields: ["representativeName", ...]} */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await guard(request, params);
  if ("error" in access) return access.error;
  const body = await request.json().catch(() => null) as { fields?: unknown } | null;
  const fields = Array.isArray(body?.fields) ? body.fields.filter((value): value is string => typeof value === "string").slice(0, 10) : [];
  if (!fields.length) return NextResponse.json({ message: "반영할 칸을 골라 주세요." }, { status: 400 });
  try {
    const applied = await applyLeadStoreSignup(access.companyId, access.id, fields, getCustomerOperationalName(access.scope.customerSession) || access.scope.customerSession?.name || "직원");
    if (applied === null) return NextResponse.json({ message: "연결된 가입 매장이 없습니다." }, { status: 404 });
    return NextResponse.json({ applied, signup: await readLeadStoreSignup(access.companyId, access.id) });
  } catch {
    return NextResponse.json({ message: "리드에 반영하지 못했습니다." }, { status: 503 });
  }
}
