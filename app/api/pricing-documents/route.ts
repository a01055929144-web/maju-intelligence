import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getCustomerOperationalName, getRequestAuthScope } from "../../../lib/auth";
import { isFeatureEnabled } from "../../../lib/feature-flags";
import { priceSheetsEnabled, documentQrDisplayEnabled, documentOrderFooterEnabled } from "../../../lib/pricing/feature";
import { canManagePriceSheets } from "../../../domains/pricing/access";
import { gateByPermission } from "../../../domains/organization/permission-gate";
import { pricingDocuments } from "../../../application/pricing/documents";
import { pricingDocumentsRepository } from "../../../lib/pricing/documents-repository";
import { documentArchiveEnabled } from "../../../lib/pricing/document-archive";
import { DocumentSendError } from "../../../domains/pricing/document-send";
import { PricingInputError } from "../../../domains/pricing/document";
import { resolveLeadContactActorName } from "../../../domains/lead/lead-action";
import { documentSharingEnabled } from "../../../lib/pricing/document-share-feature";
import { documentRequestError } from "../../../lib/pricing/document-request-error";
import { documentVatEnabled } from "../../../lib/pricing/document-vat-feature";
import { documentExtensionServerEnabled } from "../../../lib/pricing/document-extension-server";
export const dynamic = "force-dynamic";
const documents = pricingDocuments(pricingDocumentsRepository);
async function handle(request: NextRequest, write: boolean) {
  if (!priceSheetsEnabled())
    return NextResponse.json(
      { message: "사용할 수 없는 기능입니다." },
      { status: 404 },
    );
  if (write && request.headers.get("origin")) {
    let sameOrigin = false;
    try {
      const origin = new URL(request.headers.get("origin")!);
      sameOrigin =
        ["http:", "https:"].includes(origin.protocol) &&
        origin.host.toLowerCase() ===
          (request.headers.get("host") || request.nextUrl.host).toLowerCase();
    } catch {
      /* malformed Origin is rejected */
    }
    if (!sameOrigin)
      return NextResponse.json(
        { message: "같은 화면에서 다시 시도해 주세요." },
        { status: 403 },
      );
  }
  const auth = await getRequestAuthScope(request);
  if (!auth.ok)
    return NextResponse.json(
      { message: "로그인이 필요합니다." },
      { status: 401 },
    );
  if (!auth.companyId || !isFeatureEnabled("PRICING", auth.companyId))
    return NextResponse.json(
      { message: "사용할 수 없는 기능입니다." },
      { status: 404 },
    );
  const manager =
    !auth.customerSession || canManagePriceSheets(auth.customerSession);
  const legacyAllowed = manager || auth.customerSession?.workspaceRole === "sales";
  if (auth.customerSession && !gateByPermission(auth.customerSession, "quotes_prices", legacyAllowed, process.env.ROLE_PERMISSIONS_ENABLED === "true"))
    return NextResponse.json(
      { message: "문서 작성 권한이 없습니다." },
      { status: 403 },
    );
  const identity =
    auth.customerSession?.userId ||
    auth.customerSession?.companyMemberId ||
    auth.customerSession?.email ||
    auth.adminSession?.email;
  if (!identity)
    return NextResponse.json(
      { message: "작성자를 확인할 수 없습니다. 다시 로그인해 주세요." },
      { status: 403 },
    );
  const scope = {
    companyId: auth.companyId,
    actor: createHash("sha256")
      .update(
        `${auth.companyId}:${auth.customerSession ? "customer" : "admin"}:${identity}`,
      )
      .digest("hex"),
    manager,
    ...(documentOrderFooterEnabled(auth.companyId) ? { orderFooterEnabled: true } : {}),
    ...(documentQrDisplayEnabled(auth.companyId) ? { qrDisplayEnabled: true } : {}),
    documentVatEnabled: documentVatEnabled(auth.companyId),
    ...(documentSharingEnabled(auth.companyId) ? { sharingEnabled: true, actorName: resolveLeadContactActorName([getCustomerOperationalName(auth.customerSession), auth.customerSession?.name, auth.adminSession?.name]) } : {}),
    ...(documentArchiveEnabled() ? { archiveEnabled: true } : {}),
  };
  let recordSend = false;
  let sharingAction = false;
  let sharingOperation = "none";
  try {
    const page = Number(request.nextUrl.searchParams.get("page") || 1),
      // 11/4: 화면은 search 로 보내 왔는데 q 만 읽어 검색이 안 되던 문제 — 둘 다 받습니다.
      search = (request.nextUrl.searchParams.get("search") || request.nextUrl.searchParams.get("q") || "").trim();
    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      page > 100000 ||
      search.length > 100
    )
      return NextResponse.json(
        { message: "검색 조건을 확인해 주세요." },
        { status: 400 },
      );
    const input: unknown = write ? await request.json() : null;
    const requestedAction = write && input && typeof input === "object" && "action" in input && typeof input.action === "string"
      ? input.action : request.nextUrl.searchParams.get("action") || "list";
    if (requestedAction.startsWith("extension-") && !documentExtensionServerEnabled(auth.companyId))
      return NextResponse.json({ message: "문서 연장 기능을 사용할 수 없습니다." }, { status: 404 });
    recordSend = Boolean(input && typeof input === "object" && "action" in input && input.action === "record-send");
    sharingAction = Boolean(input && typeof input === "object" && "action" in input &&
      (input.action === "prepare-share" || input.action === "revoke-share" || (recordSend && "shareLinkId" in input)));
    if (sharingAction) sharingOperation = recordSend ? "record-send" : (input as { action: string }).action === "prepare-share" ? "prepare-share" : "revoke-share";
    if (sharingAction && !scope.sharingEnabled) return NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404 });
    if (sharingAction && !request.headers.get("origin")) return NextResponse.json({ message: "같은 화면에서 다시 시도해 주세요." }, { status: 403 });
    const result = write
      ? await documents.execute(scope, input)
      : await documents.read(
          scope,
          request.nextUrl.searchParams.get("action") || "list",
          {
            page,
            search,
            archived: request.nextUrl.searchParams.get("archived") === "true",
            id: request.nextUrl.searchParams.get("id"),
            ...(request.nextUrl.searchParams.get("action") === "order-footer" ? { customerId: request.nextUrl.searchParams.get("customerId") } : {}),
            productIds: request.nextUrl.searchParams
              .get("productIds")
              ?.split(",")
              .map((s) => s.trim())
              .filter(Boolean),
            productCodes: request.nextUrl.searchParams
              .get("productCodes")
              ?.split(",")
              .map((s) => s.trim())
              .filter(Boolean),
          },
        );
    return NextResponse.json(
      { result, manager, ...(scope.orderFooterEnabled ? { orderFooterAvailable: true } : {}), ...(scope.qrDisplayEnabled ? { qrDisplayAvailable: true } : {}), ...(scope.archiveEnabled ? { archiveAvailable: true } : {}) },
      { headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } },
    );
  } catch (error) {
    if (sharingAction) {
      const databaseCode = error instanceof Error ? error.message.match(/"code"\s*:\s*"([A-Z0-9]{5,12})"/)?.[1] : undefined;
      console.error("pricing_document_share_failed", { operation: sharingOperation,
        status: error instanceof DocumentSendError ? error.status : 503, ...(databaseCode ? { databaseCode } : {}) });
    }
    if (error instanceof DocumentSendError) return NextResponse.json({ message: error.message }, { status: error.status });
    // 입력 오류는 고칠 수 있게 원래 메시지 그대로(400). 409는 아래 충돌에만 쓴다.
    if (error instanceof PricingInputError) return NextResponse.json({ message: error.message }, { status: 400 });
    if (sharingAction) return NextResponse.json({ message: "공유 요청을 확인하지 못했습니다. 같은 요청으로 다시 시도해 주세요." }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
    if (recordSend) return NextResponse.json({ message: "전달 기록을 확인하지 못했습니다. 같은 요청으로 다시 시도해 주세요." }, { status: 503 });
    const { status, ...failure } = documentRequestError(error, write);
    console.error("pricing_document_request_failed", { status, code: failure.code, ...(failure.databaseCode ? { databaseCode: failure.databaseCode } : {}) });
    return NextResponse.json(failure, { status, headers: { "Cache-Control": "private, no-store" } });
  }
}
export const GET = (request: NextRequest) => handle(request, false);
export const POST = (request: NextRequest) => handle(request, true);
