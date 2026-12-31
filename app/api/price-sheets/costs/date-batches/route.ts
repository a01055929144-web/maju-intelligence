import { purchaseUploads, purchaseUploadDocuments } from "../../../../../lib/pricing/purchase-upload-history";
import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope } from "@/lib/auth";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { priceSheetsEnabled } from "@/lib/pricing/feature";
import { MAX_PURCHASE_DATE_BODY_BYTES, validDate, validId, validPurchaseDateRows } from "../../../../../domains/pricing/purchase-cost-date";
import { validPendingPurchaseImportRows } from "../../../../../domains/pricing/purchase-import-recovery";
import { getPurchaseDateBatch, purchaseDateEnabled, purchaseDateError, purchaseHistoryOnlyDefaultEnabled, restorePurchaseDateBatch, savePurchaseDateBatch, undatedPurchasePrices } from "../../../../../lib/pricing/purchase-cost-date";
import { postPurchaseDocuments, purchaseBatchDates, purchaseDocumentRangeWindows, purchaseDocumentsEnabled, purchaseDocumentWindows } from "../../../../../lib/pricing/purchase-documents";
import { listPendingPurchaseImportRows, purchaseImportRecoveryEnabled, resolvePendingPurchaseImportRows, savePendingPurchaseImportRows } from "../../../../../lib/pricing/purchase-import-recovery";
export const dynamic = "force-dynamic";
async function scope(request: NextRequest, companyId?: string) {
  // OFF before session inspection, schema reads, or any RPC.
  if (!companyId || !priceSheetsEnabled() || !purchaseDateEnabled(companyId)) return { error: NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404 }) };
  const auth = await getRequestAuthScope(request, companyId);
  if (!auth.ok || auth.companyId !== companyId) return { error: NextResponse.json({ message: "로그인이 필요합니다." }, { status: 401 }) };
  if (!isFeatureEnabled("PRICING", companyId)) return { error: NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404 }) };
  if (auth.customerSession && !canManagePriceSheets(auth.customerSession)) return { error: NextResponse.json({ message: "대표·관리자 권한이 필요합니다." }, { status: 403 }) };
  return { auth };
}
// ERP-19: 저장 뒤 매입 전표 반영(3일씩 RPC)까지 한 요청에서 끝낸다.
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const checked = await scope(request, request.nextUrl.searchParams.get("companyId") || undefined);
  if (checked.error) return checked.error;
  try {
    if (request.nextUrl.searchParams.get("uploads") === "1") {
      const company = checked.auth!.companyId!;
      const id = request.nextUrl.searchParams.get("batchId");
      const page = Number(request.nextUrl.searchParams.get("page") ?? 0);
      if ((id !== null && !validId(id)) || !Number.isSafeInteger(page) || page < 0 || page > 100000)
        return NextResponse.json({ message: "조회할 업로드를 확인해 주세요." }, { status: 400 });
      const history = id ? await purchaseUploadDocuments(company, id) : await purchaseUploads(company, page);
      if (!history) return NextResponse.json({ message: "완료된 업로드가 없습니다. 이력을 새로고침해 주세요." }, { status: 404 });
      return NextResponse.json({ enabled: true, ...history }, { headers: { "Cache-Control": "no-store" } });
    }
    if (request.nextUrl.searchParams.get("recovery") === "pending") {
      if (!purchaseImportRecoveryEnabled(checked.auth!.companyId!)) return NextResponse.json({ enabled: false, rows: [] });
      return NextResponse.json({ enabled: true, rows: await listPendingPurchaseImportRows(checked.auth!.companyId!) }, { headers: { "Cache-Control": "no-store" } });
    }
    const batchId = request.nextUrl.searchParams.get("batchId");
    if (batchId) {
      if (!validId(batchId)) return NextResponse.json({ message: "저장 요청 번호를 확인해 주세요." }, { status: 400 });
      return NextResponse.json({ enabled: true, batch: await getPurchaseDateBatch(checked.auth!.companyId!, batchId) }, { headers: { "Cache-Control": "no-store" } });
    }
    const [latestBatch, undatedPrices] = await Promise.all([getPurchaseDateBatch(checked.auth!.companyId!), undatedPurchasePrices(checked.auth!.companyId!)]);
    return NextResponse.json({ enabled: true, purchaseDocumentsEnabled: purchaseDocumentsEnabled(checked.auth!.companyId!), historyOnlyDefaultEnabled: purchaseHistoryOnlyDefaultEnabled(checked.auth!.companyId!), maxRows: 5000, latestBatch, undatedPrices }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ message: "날짜별 저장 상태를 확인하지 못했습니다. 잠시 후 새로고침해 주세요." }, { status: 503 }); }
}
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const parsed = new URL(origin);
      if (!["http:", "https:"].includes(parsed.protocol) || parsed.host.toLowerCase() !== (request.headers.get("host") || request.nextUrl.host).toLowerCase()) return NextResponse.json({ message: "같은 화면에서 다시 시도해 주세요." }, { status: 403 }); }
    catch { return NextResponse.json({ message: "요청을 확인해 주세요." }, { status: 403 }); }
  }
  if (Number(request.headers.get("content-length")) > MAX_PURCHASE_DATE_BODY_BYTES) return NextResponse.json({ message: "파일의 저장 요청이 너무 큽니다. 원본을 보관하고 담당자에게 문의해 주세요." }, { status: 413 });
  const reader = request.body?.getReader();
  if (!reader) return NextResponse.json({ message: "요청을 확인해 주세요." }, { status: 400 });
  const chunks: Uint8Array[] = []; let bytes = 0;
  try {
    while (true) {
      const part = await reader.read(); if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > MAX_PURCHASE_DATE_BODY_BYTES) { await reader.cancel(); return NextResponse.json({ message: "파일의 저장 요청이 너무 큽니다. 원본을 보관하고 담당자에게 문의해 주세요." }, { status: 413 }); }
      chunks.push(part.value);
    }
  } catch { return NextResponse.json({ message: "요청을 읽지 못했습니다. 다시 시도해 주세요." }, { status: 400 }); }
  const raw = new Uint8Array(bytes); let offset = 0;
  chunks.forEach(chunk => { raw.set(chunk, offset); offset += chunk.length; });
  let body: unknown;
  try { body = JSON.parse(new TextDecoder().decode(raw)); } catch { body = null; }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ message: "요청을 확인해 주세요." }, { status: 400 });
  const input = body as Record<string, unknown>;
  const checked = await scope(request, typeof input.companyId === "string" ? input.companyId : undefined);
  if (checked.error) return checked.error;
  const companyId = checked.auth!.companyId!;
  const actor = (checked.auth!.customerSession?.name || checked.auth!.adminSession?.name || "운영자").slice(0, 100);
  try {
    if (input.action === "save-recovery") {
      if (!purchaseImportRecoveryEnabled(companyId)) return NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404 });
      if (typeof input.sourceDigest !== "string" || !/^[a-f0-9]{64}$/.test(input.sourceDigest) || !validPendingPurchaseImportRows(input.recoveryRows))
        return NextResponse.json({ message: "미저장 원본 행을 확인해 주세요." }, { status: 400 });
      return NextResponse.json({ rows: await savePendingPurchaseImportRows(companyId, input.sourceDigest, input.recoveryRows) });
    }
    if (input.action === "resolve-recovery") {
      if (!purchaseImportRecoveryEnabled(companyId)) return NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404 });
      const ids = Array.isArray(input.recoveryIds) ? input.recoveryIds.filter((id): id is string => validId(id)) : [];
      if (!ids.length || ids.length > 5000 || !validId(input.batchId)) return NextResponse.json({ message: "해결한 행을 확인해 주세요." }, { status: 400 });
      const resolved = await resolvePendingPurchaseImportRows(companyId, ids, input.batchId);
      return NextResponse.json({ resolved });
    }
    if (input.action === "post-documents") {
      // 되채우기·다시 반영: 지정 기간(최대 31일)을 3일씩 매입 전표로 맞춘다.
      if (!purchaseDocumentsEnabled(companyId)) return NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404 });
      const from = typeof input.from === "string" ? input.from : "", to = typeof input.to === "string" ? input.to : "";
      const windows = validDate(from) && validDate(to) ? purchaseDocumentRangeWindows(from, to) : [];
      if (!windows.length || windows.length > 11) return NextResponse.json({ message: "반영할 기간을 31일 안으로 골라 주세요." }, { status: 400 });
      return NextResponse.json({ purchaseDocuments: await postPurchaseDocuments(companyId, windows, actor) });
    }
    if (!validId(input.batchId)) return NextResponse.json({ message: "저장 요청 번호를 확인해 주세요." }, { status: 400 });
    if (input.action === "restore") {
      const dates = purchaseDocumentsEnabled(companyId) ? await purchaseBatchDates(companyId, input.batchId) : [];
      const restored = await restorePurchaseDateBatch(companyId, input.batchId, actor);
      return NextResponse.json({ ...restored, purchaseDocuments: dates.length ? await postPurchaseDocuments(companyId, purchaseDocumentWindows(dates), actor) : undefined });
    }
    if (input.action !== "save" || !validDate(input.receiptDate) || typeof input.fileName !== "string" || !input.fileName.trim() || input.fileName.length > 255 || !validPurchaseDateRows(input.rows))
      return NextResponse.json({ message: "원본 거래행과 상품·단가 선택을 확인해 주세요. 최대 5,000행까지 저장할 수 있습니다." }, { status: 400 });
    // The SQL RPC owns recalculation and rollback. Never issue a second pricing command here.
    if (input.rows.some(row => row.recoveryId) && !purchaseImportRecoveryEnabled(companyId))
      return NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404 });
    const saved = await savePurchaseDateBatch(companyId, input.batchId, input.receiptDate, input.fileName, actor, input.rows);
    // 전표 반영 실패는 업로드 저장을 되돌리지 않는다(같은 기간으로 다시 반영 가능).
    const purchaseDocuments = purchaseDocumentsEnabled(companyId)
      ? await postPurchaseDocuments(companyId, purchaseDocumentWindows(input.rows.map(row => row.priceDate)), actor).catch(() => ({ error: true as const }))
      : undefined;
    return NextResponse.json({ ...saved, purchaseDocuments });
  } catch (error) { return NextResponse.json({ message: purchaseDateError(error) }, { status: 409 }); }
}
