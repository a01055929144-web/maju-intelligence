import { customerSidebar } from "@/lib/customer-sidebar";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { priceSheetsEnabled } from "@/lib/pricing/feature";
import { redirect } from "next/navigation";
import { CustomerAppShell } from "@/components/customer-app-shell";
import { ProductSupplierWorkspace } from "@/components/product-supplier-workspace";
import { customerHasCapability, getAdminSession, getCustomerSession, resolvePageCompanyId } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { listProductSupplierDirectory, type ProductSupplierDirectory } from "@/lib/product-suppliers";

export const dynamic = "force-dynamic";

export default async function ProductSuppliersPage({ searchParams }: { searchParams?: Promise<{ companyId?: string; review?: string }> }) {
  const params = await searchParams;
  const customerSession = await getCustomerSession();
  const adminSession = await getAdminSession();
  if (!customerSession && !adminSession) redirect("/dashboard/login");
  if (customerSession && !customerHasCapability(customerSession, "manage_sales")) redirect("/dashboard");
  if (!customerSession && adminSession && !params?.companyId) redirect("/admin/companies");
  const companyId = resolvePageCompanyId(customerSession, adminSession, params?.companyId) || "";
  let data: ProductSupplierDirectory = { comparisons: [], costHistory: [], imports: [], products: [], suppliers: [] };
  let loadError = "";
  try {
    data = await listProductSupplierDirectory(companyId);
  } catch {
    loadError = "매입처 목록을 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.";
  }
  const isAdminPreview = Boolean(adminSession && !customerSession);
  const canReviewMatches = priceSheetsEnabled() && isFeatureEnabled("PRICING", companyId)
    && (isAdminPreview || Boolean(customerSession && canManagePriceSheets(customerSession)));

  return (
    <CustomerAppShell initialSidebar={customerSidebar(customerSession)} active="suppliers" companyName={customerSession?.companyName || "선택 고객사"} mode={isAdminPreview ? "admin-preview" : "customer"} previewCompanyId={isAdminPreview ? companyId : undefined} subtitle="매입처별 상품, 확정 원가, 원가 이력과 업로드 이력을 한 흐름에서 확인합니다." title="매입처 관리" userName={customerSession?.name || "관리자"} workspaceRole={customerSession?.workspaceRole}>
      <section className="w-full space-y-4 lg:p-4">
        <ProductSupplierWorkspace reviewMatches={params?.review === "matches"} canReviewMatches={canReviewMatches} companyId={isAdminPreview ? companyId : ""} data={data} loadError={loadError} partnerContactsV2={isFeatureEnabled("PARTNER_CONTACTS_V2", companyId)} />
      </section>
    </CustomerAppShell>
  );
}

