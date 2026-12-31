import { customerSidebar } from "@/lib/customer-sidebar";
import { ErpSummary } from "./erp-summary";
import { notFound, redirect } from "next/navigation";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { erpImportHistoryKinds, listErpImportHistory } from "@/lib/erp-import/history";
import { CustomerAppShell } from "@/components/customer-app-shell";
import { taxSummaryEnabled } from "@/lib/partner-ledger-tax-summary";
import { periodStatementsEnabled } from "@/lib/partner-ledger-period-statements";
import { purchaseTaxEnabled } from "@/lib/partner-ledger-purchase-tax";
import { ledgerPrintEnabled } from "@/lib/partner-ledger-print";
import { receivablesEnabled } from "@/lib/partner-ledger-receivables";
import { BusinessDocumentWorkspace } from "@/components/business-document-workspace";
import { customerHasCapability, getAdminSession, getCustomerSession, resolvePageCompanyId } from "@/lib/auth";
import { getBusinessDocument } from "@/lib/business-documents";
import { readOrderSaleDocuments } from "@/lib/pricing/store-order-sale-document";
import { erpOrderDocumentsEnabled } from "@/lib/erp-order-documents-feature";
import { businessDocumentCancellationEnabled } from "@/lib/business-document-cancellation-feature";
export const dynamic = "force-dynamic";
const documentReference = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
export default async function BusinessDocumentsPage({ searchParams }: { searchParams?: Promise<{ companyId?: string; partnerType?: string; partnerId?: string; documentId?: string; orderId?: string; erpHistory?: string; view?: string }> }) {
  const params = await searchParams;
  const customerSession = await getCustomerSession();
  if (params && Object.prototype.hasOwnProperty.call(params, "erpHistory")) {
    if (params.erpHistory !== "1" || Object.keys(params).length !== 1) notFound();
    if (!customerSession) redirect("/dashboard/login");
    if (!customerHasCapability(customerSession, "manage_sales")) notFound();
    const historyKinds = erpImportHistoryKinds(customerSession.companyId,
      customerHasCapability(customerSession, "manage_customers"), canManagePriceSheets(customerSession));
    if (!historyKinds.length) notFound();
    const history = await listErpImportHistory(customerSession.companyId, historyKinds).catch(() => null);
    const statusLabels = { claimed: "처리 중·확인 필요", processed: "처리 완료", failed: "처리 실패", needs_review: "검토 필요" };
    return <CustomerAppShell initialSidebar={customerSidebar(customerSession)} active="erp-documents" companyName={customerSession.companyName || "선택 고객사"} mode="customer" title="ERP 파일 실행 이력" userName={customerSession.name} workspaceRole={customerSession.workspaceRole}>
      <div className="mx-auto max-w-[1560px] lg:p-4"><section aria-labelledby="erp-import-history" className="space-y-3">
      <h2 className="text-lg font-semibold" id="erp-import-history">ERP 파일 실행 이력</h2>
      <p className="text-sm text-slate-600">조회 전용 · {historyKinds.map(kind => kind === "sales" ? "판매" : "구매").join(" · ")} · 최근 30건</p>
      {history === null ? <p role="alert">실행 이력을 조회할 수 없습니다. ERP 실행 이력 설정을 확인해 주세요.</p>
        : history.length ? <ul className="divide-y rounded-lg border bg-white">
          {history.map(row => <li className="flex flex-wrap items-baseline gap-x-3 gap-y-1 p-3 text-sm" key={row.id}>
            <time dateTime={row.created_at}>{new Date(row.created_at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}</time>
            <span>{row.file_kind === "sales" ? "판매" : "구매"} · {row.source === "manual" ? "수동" : "자동"}</span>
            <span>{statusLabels[row.result]} · 처리 {row.row_count}건 · 검토 {row.review_count}건</span>
          </li>)}
        </ul> : <p>표시할 실행 이력이 없습니다.</p>}
    </section></div>
    </CustomerAppShell>;
  }
  const adminSession = await getAdminSession();
  if (!customerSession && !adminSession) redirect("/dashboard/login");
  if (customerSession && !customerHasCapability(customerSession, "manage_sales")) redirect("/dashboard");
  if (!customerSession && adminSession && !params?.companyId) redirect("/admin/companies");
  const companyId = resolvePageCompanyId(customerSession, adminSession, params?.companyId) || ""; const preview = Boolean(adminSession && !customerSession);
  const showHistoryLink = customerSession && erpImportHistoryKinds(companyId,
    customerHasCapability(customerSession, "manage_customers"), canManagePriceSheets(customerSession)).length > 0;
  const partnerType = params?.partnerType === "customer" || params?.partnerType === "supplier" ? params.partnerType : undefined;
  const partnerId = partnerType ? params?.partnerId?.trim() : undefined;
  const documentId = typeof params?.documentId === "string" ? params.documentId.trim() : "";
  const orderId = typeof params?.orderId === "string" ? params.orderId.trim().toLowerCase() : "";
  const linkedDocument = await (async () => {
    if (!companyId) return null;
    if (documentId) return documentReference.test(documentId) ? getBusinessDocument(companyId, documentId) : null;
    if (!documentReference.test(orderId)) return null;
    const source = (await readOrderSaleDocuments(companyId, [orderId])).get(orderId);
    return source ? getBusinessDocument(companyId, source.id) : null;
  })().catch(() => null);
  const lookupMessage = linkedDocument ? "" : documentId ? "전표를 열지 못했습니다."
    : orderId ? (documentReference.test(orderId) ? "주문에 연결된 매출전표를 열지 못했습니다." : "주문 ID를 확인해 주세요.") : "";
  return <CustomerAppShell initialSidebar={customerSidebar(customerSession)} active="erp-documents" companyName={customerSession?.companyName || "선택 고객사"} mode={preview ? "admin-preview" : "customer"} previewCompanyId={preview ? companyId : undefined} subtitle="매출·매입·반품을 전표 한 곳에서 기록하고 거래처원장으로 이어갑니다." title="전표·거래처원장" userName={customerSession?.name || "관리자"} workspaceRole={customerSession?.workspaceRole}><section className="mx-auto max-w-[1560px] lg:p-4">
    {receivablesEnabled(companyId) && process.env.ERP_COLLECTIONS_ENABLED === "true" && <a className="maju-button-secondary mb-3" href={"/operations/documents/collections" + (preview ? "?companyId=" + encodeURIComponent(companyId) : "")}>미수 관리</a>}
    {taxSummaryEnabled(companyId) && <a className="maju-button-secondary mb-3" href={"/operations/documents/tax-summary" + (preview ? "?companyId=" + encodeURIComponent(companyId) : "")}>월별 세금계산서 대상</a>}
    {purchaseTaxEnabled(companyId) && <a className="maju-button-secondary mb-3" href={"/operations/documents/purchase-tax" + (preview ? "?companyId=" + encodeURIComponent(companyId) : "")}>매입 세금계산서 대조</a>}
    {showHistoryLink && <a className="maju-button-secondary mb-3" href="/operations/documents?erpHistory=1">ERP 파일 실행 이력</a>}
    {params?.view === "home" ? <ErpSummary companyId={companyId} preview={preview} /> :
      <a className="mb-3 inline-block font-semibold text-slate-900 underline" href={`/operations/documents?view=home${preview ? "&companyId=" + encodeURIComponent(companyId) : ""}`}>ERP 요약 홈</a>}
    <form action="/operations/documents" className="mb-4 flex flex-wrap items-end gap-2" method="get">
    {preview && <input name="companyId" type="hidden" value={companyId} />}
    <label className="text-sm font-semibold">매장 주문 ID<input className="maju-input mt-1 block w-72 max-w-full" defaultValue={orderId} name="orderId" required /></label>
    <button className="maju-button-secondary" type="submit">연결 매출전표 열기</button>
  </form><BusinessDocumentWorkspace initialView={params?.view} showStatements={periodStatementsEnabled(companyId)} showLedgerPrint={ledgerPrintEnabled(companyId)} showReceivables={receivablesEnabled(companyId)} key={documentId || orderId || params?.view} initialDocument={linkedDocument ?? undefined} initialMessage={lookupMessage} cancellationEnabled={businessDocumentCancellationEnabled(companyId)} companyId={preview ? companyId : ""} ledgerCompanyId={companyId} initialPartner={partnerType && partnerId ? { id: partnerId, type: partnerType } : undefined} returnEnabled={erpOrderDocumentsEnabled(companyId)} /></section></CustomerAppShell>;
}

