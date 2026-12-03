import { redirect } from "next/navigation";
import { CustomerAppShell } from "@/components/customer-app-shell";
import { BusinessDocumentWorkspace } from "@/components/business-document-workspace";
import { customerHasCapability, getAdminSession, getCustomerSession, resolvePageCompanyId } from "@/lib/auth";
import { getBusinessDocument } from "@/lib/business-documents";
import { erpOrderDocumentsEnabled } from "@/lib/erp-order-documents-feature";
import { businessDocumentCancellationEnabled } from "@/lib/business-document-cancellation-feature";
export const dynamic = "force-dynamic";
export default async function BusinessDocumentsPage({ searchParams }: { searchParams?: Promise<{ companyId?: string; partnerType?: string; partnerId?: string; documentId?: string }> }) {
  const params = await searchParams; const customerSession = await getCustomerSession(); const adminSession = await getAdminSession();
  if (!customerSession && !adminSession) redirect("/dashboard/login");
  if (customerSession && !customerHasCapability(customerSession, "manage_sales")) redirect("/dashboard");
  if (!customerSession && adminSession && !params?.companyId) redirect("/admin/companies");
  const companyId = resolvePageCompanyId(customerSession, adminSession, params?.companyId) || ""; const preview = Boolean(adminSession && !customerSession);
  const partnerType = params?.partnerType === "customer" || params?.partnerType === "supplier" ? params.partnerType : undefined;
  const partnerId = partnerType ? params?.partnerId?.trim() : undefined;
  const documentId = typeof params?.documentId === "string" ? params.documentId.trim() : "";
  const linkedDocument = companyId && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(documentId)
    ? await getBusinessDocument(companyId, documentId).catch(() => null)
    : null;
  return <CustomerAppShell active="erp-documents" companyName={customerSession?.companyName || "선택 고객사"} mode={preview ? "admin-preview" : "customer"} previewCompanyId={preview ? companyId : undefined} subtitle="매출·매입·반품을 전표 한 곳에서 기록하고 거래처원장으로 이어갑니다." title="전표·거래처원장" userName={customerSession?.name || "관리자"} workspaceRole={customerSession?.workspaceRole}><section className="mx-auto max-w-[1560px] px-4 py-4"><BusinessDocumentWorkspace key={documentId} initialDocument={linkedDocument ?? undefined} initialMessage={documentId && !linkedDocument ? "전표를 열지 못했습니다." : ""} cancellationEnabled={businessDocumentCancellationEnabled(companyId)} companyId={preview ? companyId : ""} initialPartner={partnerType && partnerId ? { id: partnerId, type: partnerType } : undefined} returnEnabled={erpOrderDocumentsEnabled(companyId)} /></section></CustomerAppShell>;
}

