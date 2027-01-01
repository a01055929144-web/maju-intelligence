import { customerSidebar } from "@/lib/customer-sidebar";
import { notFound, redirect } from "next/navigation";
import { CustomerAppShell } from "@/components/customer-app-shell";
import { NewStoreCustomerReview } from "@/components/partners/new-store-customer-review";
import { NewStoreReviewV2 } from "@/components/partners/new-store-review-v2";
import { customerHasCapability, getAdminSession, getCustomerSession, resolvePageCompanyId } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";

export default async function NewStoresPage({ searchParams }: { searchParams?: Promise<{ companyId?: string }> }) {
  const query = await searchParams || {}, customer = await getCustomerSession(), admin = await getAdminSession();
  if (!customer && !admin) redirect("/dashboard/login");
  const companyId = resolvePageCompanyId(customer, admin, query.companyId), preview = Boolean(admin && !customer);
  if (!companyId || !isFeatureEnabled("PARTNER_REGISTRATION", companyId) || !isFeatureEnabled("NEW_STORE_CUSTOMER_REVIEW", companyId) || (customer && !customerHasCapability(customer, "manage_customers"))) notFound();
  return <CustomerAppShell initialSidebar={customerSidebar(customer)} active="customers" companyName={customer?.companyName || "선택 고객사"} mode={preview ? "admin-preview" : "customer"} previewCompanyId={preview ? companyId : undefined} title="새 매장 확인" userName={customer?.name || admin?.name} workspaceRole={customer?.workspaceRole}><main className={`mx-auto w-full px-4 py-4 ${isFeatureEnabled("NEW_STORE_REVIEW_V2", companyId) ? "max-w-6xl" : "max-w-4xl"}`}>{isFeatureEnabled("NEW_STORE_REVIEW_V2", companyId) ? <NewStoreReviewV2 companyId={preview ? companyId : ""} /> : <NewStoreCustomerReview companyId={preview ? companyId : ""} />}</main></CustomerAppShell>;
}
