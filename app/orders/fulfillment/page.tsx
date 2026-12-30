import { purchaseOrdersEnabled } from "@/lib/purchase-orders-feature";
import { notFound, redirect } from "next/navigation";
import { getAdminSession, getCustomerSession, resolvePageCompanyId } from "@/lib/auth";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { orderFulfillmentEnabled } from "@/lib/order-fulfillment-feature";
import { CustomerAppShell } from "@/components/customer-app-shell";
import { OrderFulfillmentWorkspace } from "@/components/order-fulfillment-workspace";
import { gateByPermission } from "@/domains/organization/permission-gate";

export const dynamic = "force-dynamic";
export default async function FulfillmentPage({ searchParams }: { searchParams?: Promise<{ companyId?: string; deliveryDate?: string }> }) {
  const customer = await getCustomerSession(); const admin = await getAdminSession();
  if (!customer && !admin) redirect("/dashboard/login");
  const query = await searchParams;
  const companyId = resolvePageCompanyId(customer, admin, query?.companyId);
  const legacyCanView = !customer || canManagePriceSheets(customer) || ["sales", "delivery", "driver"].includes(customer.workspaceRole || "");
  const canView = gateByPermission(customer, "orders_fulfillment", legacyCanView, process.env.ROLE_PERMISSIONS_ENABLED === "true");
  if (!companyId || !orderFulfillmentEnabled(companyId) || !canView) notFound();
  const preview = Boolean(admin && !customer);
  const canDispatch = Boolean(customer && canManagePriceSheets(customer));
  return <CustomerAppShell active="revenue" companyName={customer?.companyName || "선택 고객사"} mode={preview ? "admin-preview" : "customer"} previewCompanyId={preview ? companyId : undefined} title="출고 준비" userName={customer?.name || admin?.name} workspaceRole={customer?.workspaceRole}><main className="w-full lg:p-4"><OrderFulfillmentWorkspace ordersEnabled={canDispatch && purchaseOrdersEnabled(companyId)} canDispatch={canDispatch} companyId={companyId} initialDeliveryDate={query?.deliveryDate} preview={preview} /></main></CustomerAppShell>;
}
