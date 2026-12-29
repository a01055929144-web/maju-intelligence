import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { CompanyDocumentError, listCompanyDocuments, updateCompanyLibraryDocument, uploadCompanyLibraryDocument } from "@/lib/company-documents";
import { isId } from "@/domains/pricing/document";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

function fail(error: unknown) {
  if (error instanceof CompanyDocumentError) return NextResponse.json({ message: error.message }, { status: error.status, headers });
  return NextResponse.json({ message: "자료함을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요." }, { status: 500, headers });
}

/** 회사 자료함 목록(회사 구성원). */
export async function GET(request: NextRequest) {
  const scope = await getRequestAuthScope(request, request.nextUrl.searchParams.get("companyId") || undefined);
  if (!scope.ok || !scope.companyId) return NextResponse.json({ message: "Unauthorized" }, { status: 401, headers });
  try {
    return NextResponse.json({ documents: await listCompanyDocuments(scope.companyId),
      canEdit: scope.role === "admin" || scopeHasCapability(scope, "manage_company") }, { headers });
  } catch (error) { return fail(error); }
}

/** 올리기(회사 정보 관리 권한). multipart: companyId, kind, title, file */
export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  const scope = await getRequestAuthScope(request, String(form?.get("companyId") || "") || undefined);
  if (!scope.ok || !scope.companyId) return NextResponse.json({ message: "Unauthorized" }, { status: 401, headers });
  if (scope.role !== "admin" && !scopeHasCapability(scope, "manage_company")) return NextResponse.json({ message: "자료를 올릴 권한이 없습니다." }, { status: 403, headers });
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ message: "파일을 선택해 주세요." }, { status: 400, headers });
  try {
    await uploadCompanyLibraryDocument({ companyId: scope.companyId, kind: form?.get("kind"), title: form?.get("title") || file.name.replace(/\.[^.]+$/, ""),
      filename: file.name, contentType: file.type, bytes: await file.arrayBuffer(), actorName: scope.customerSession?.name || scope.adminSession?.name || "관리자" });
    return NextResponse.json({ documents: await listCompanyDocuments(scope.companyId) }, { headers });
  } catch (error) { return fail(error); }
}

/** 이름·종류 바꾸기, 지우기(보관함에서 숨김). */
export async function PATCH(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { companyId?: string; id?: string; title?: unknown; kind?: unknown; remove?: boolean } | null;
  const scope = await getRequestAuthScope(request, body?.companyId);
  if (!scope.ok || !scope.companyId) return NextResponse.json({ message: "Unauthorized" }, { status: 401, headers });
  if (scope.role !== "admin" && !scopeHasCapability(scope, "manage_company")) return NextResponse.json({ message: "자료를 바꿀 권한이 없습니다." }, { status: 403, headers });
  if (!isId(body?.id)) return NextResponse.json({ message: "자료를 찾을 수 없습니다." }, { status: 404, headers });
  try {
    await updateCompanyLibraryDocument(scope.companyId, body!.id as string, { title: body?.title, kind: body?.kind, remove: body?.remove === true });
    return NextResponse.json({ documents: await listCompanyDocuments(scope.companyId) }, { headers });
  } catch (error) { return fail(error); }
}
