import { customerSidebar } from "@/lib/customer-sidebar";
import { notFound, redirect } from "next/navigation";
import { getAdminSession, getCustomerSession, resolvePageCompanyId } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { priceSheetsEnabled } from "@/lib/pricing/feature";
import { storeOrderingEnabled } from "@/lib/pricing/store-order-feature";
import { StoreLinksWorkspace } from "@/components/store-links-workspace";
import { storeLinkDetailEnabled } from "@/lib/pricing/store-link-detail-feature";
import { CustomerAppShell } from "@/components/customer-app-shell";
import { PricingTabs } from "@/components/pricing-tabs";
import { CompanyDocumentLinks } from "@/components/company-document-links";
import { companyUsesStorePrices } from "@/lib/pricing/store-price-usage";
import { CompanySalesLinkSection } from "@/components/company-sales-link-section";
import { companySalesLinkEnabled } from "@/lib/pricing/company-sales-link";

export const dynamic = "force-dynamic";

export default async function StoreLinksPage({ searchParams }: {
  searchParams?: Promise<{ companyId?: string; documentId?: string; versionId?: string }>;
}) {
  if (!priceSheetsEnabled() || !storeOrderingEnabled()) notFound();
  const customer = await getCustomerSession();
  const admin = await getAdminSession();
  if (!customer && !admin) redirect("/dashboard/login");
  const params = await searchParams;
  const companyId = resolvePageCompanyId(customer, admin, params?.companyId);
  const initial = params?.documentId && params.versionId && params.companyId === companyId
    ? { documentId: params.documentId, versionId: params.versionId } : undefined;
  if (!companyId || !(isFeatureEnabled("PRICING", companyId) && isFeatureEnabled("STORE_ORDERING", companyId)) ||
    (customer && !canManagePriceSheets(customer))) notFound();
  // CX-140 ⑤: 플래그가 켜진 회사만 공통 틀(CustomerAppShell + PricingTabs)과 공개 링크 표. 꺼져 있으면 지금과 같다.
  if (!isFeatureEnabled("COMPANY_LINK_UNIFY", companyId))
    return <main className="w-full p-4"><StoreLinksWorkspace key={JSON.stringify([companyId, initial])} initial={initial} companyId={companyId} detailEnabled={storeLinkDetailEnabled(companyId)} /></main>;
  const preview = Boolean(admin && !customer);
  const showStorePrices = await companyUsesStorePrices(companyId);
  const salesLink = companySalesLinkEnabled(companyId);
  return <CustomerAppShell initialSidebar={customerSidebar(customer)} headerNav={<PricingTabs active="links" previewCompanyId={preview ? companyId : undefined} showStorePrices={showStorePrices} />} active="revenue" companyName={customer?.companyName || "선택 고객사"} mode={preview ? "admin-preview" : "customer"} previewCompanyId={preview ? companyId : undefined} title="링크" userName={customer?.name || admin?.name} workspaceRole={customer?.workspaceRole}>
    <section className="w-full space-y-6">
      {/* 2026-12-14 링크 정리: ① 회사 영업 링크 1개 ② 단가표·견적서마다 링크 1개. 매장은 영업 링크로 가입·로그인해
          정해진 카탈로그와 ★ 즐겨찾기로 주문하므로, 매장별 링크는 이미 보낸 것을 확인·회수할 때만 열어 본다. */}
      {salesLink ? <CompanySalesLinkSection companyId={companyId} previewCompanyId={preview ? companyId : undefined} /> : null}
      <CompanyDocumentLinks companyId={preview ? companyId : undefined} showSheetPicker={!salesLink} />
      <details open={Boolean(initial)} className="group rounded-lg border border-slate-200 bg-white">
        <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-2 px-4 py-3">
          <span className="font-bold text-slate-900">매장별 링크 (이전 방식)</span>
          <span className="text-sm text-slate-600">예전에 매장마다 보낸 링크를 확인·회수할 때만 엽니다. 새 매장은 회사 영업 링크로 가입합니다.</span>
        </summary>
        <div className="border-t border-slate-200 p-4"><StoreLinksWorkspace key={JSON.stringify([companyId, initial])} initial={initial} companyId={companyId} detailEnabled={storeLinkDetailEnabled(companyId)} /></div>
      </details>
    </section>
  </CustomerAppShell>;
}
