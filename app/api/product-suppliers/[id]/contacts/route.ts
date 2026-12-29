import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { createSupplierContact, listSupplierContacts } from "@/lib/supplier-contacts";

export const dynamic = "force-dynamic";

async function access(request: NextRequest, companyId?: string) {
  const scope = await getRequestAuthScope(request, companyId);
  if (!scope.ok) return { response: NextResponse.json({ message: "Unauthorized" }, { status: 401 }) };
  if (!isFeatureEnabled("PARTNER_CONTACTS_V2", scope.companyId)) return { response: NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404 }) };
  if (!scopeHasCapability(scope, "manage_sales")) return { response: NextResponse.json({ message: "매입처 연락처를 관리할 권한이 없습니다." }, { status: 403 }) };
  return { scope };
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const result = await access(request, request.nextUrl.searchParams.get("companyId") || undefined);
  if ("response" in result) return result.response;
  const { id } = await params;
  try {
    return NextResponse.json({ contacts: await listSupplierContacts(result.scope.companyId!, id) });
  } catch {
    return NextResponse.json({ message: "매입처 연락처를 불러오지 못했습니다." }, { status: 409 });
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const body = await request.json().catch(() => null) as { companyId?: string; role?: string; name?: string; phone?: string; email?: string; memo?: string } | null;
  const result = await access(request, body?.companyId);
  if ("response" in result) return result.response;
  const role = body?.role?.trim() || "담당자";
  const name = body?.name?.trim() || "";
  const phone = body?.phone?.trim() || "";
  const email = body?.email?.trim() || "";
  const memo = body?.memo?.trim() || "";
  if (!name || name.length > 100 || role.length > 50 || phone.length > 30 || email.length > 254 || memo.length > 500) {
    return NextResponse.json({ message: "연락처 입력값을 확인해 주세요." }, { status: 400 });
  }
  const { id } = await params;
  try {
    return NextResponse.json({ contact: await createSupplierContact(result.scope.companyId!, id, { role, name, phone, email, memo }) }, { status: 201 });
  } catch {
    return NextResponse.json({ message: "매입처 연락처를 저장하지 못했습니다." }, { status: 409 });
  }
}
