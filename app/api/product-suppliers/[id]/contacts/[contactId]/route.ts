import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { deleteSupplierContact } from "@/lib/supplier-contacts";

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string; contactId: string }> }) {
  const scope = await getRequestAuthScope(request, request.nextUrl.searchParams.get("companyId") || undefined);
  if (!scope.ok) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  if (!isFeatureEnabled("PARTNER_CONTACTS_V2", scope.companyId)) return NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404 });
  if (!scopeHasCapability(scope, "manage_sales")) return NextResponse.json({ message: "매입처 연락처를 삭제할 권한이 없습니다." }, { status: 403 });
  const { id, contactId } = await params;
  try {
    await deleteSupplierContact(scope.companyId!, id, contactId);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ message: "매입처 연락처를 삭제하지 못했습니다." }, { status: 409 });
  }
}
