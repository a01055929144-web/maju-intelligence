import { customerSidebar } from "@/lib/customer-sidebar";
import { notFound, redirect } from "next/navigation";
import { customerHasCapability, getAdminSession, getCustomerSession, resolvePageCompanyId } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { priceSheetsEnabled } from "@/lib/pricing/feature";
import { storeOrderingEnabled } from "@/lib/pricing/store-order-feature";
import { CustomerAppShell } from "@/components/customer-app-shell";
import { OrderInboxWorkspace } from "@/components/order-inbox-workspace";
import { orderFulfillmentEnabled } from "@/lib/order-fulfillment-feature";
import { orderListExportEnabled } from "@/lib/order-list-export-feature";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { orderPushStaffScope } from "@/lib/order-push";

export const dynamic = "force-dynamic";

export default async function OrdersPage({ searchParams }: {
  searchParams?: Promise<{ companyId?: string; orderId?: string | string[]; period?: string; basis?: string; from?: string; to?: string }>;
}) {
  if (!priceSheetsEnabled() || !storeOrderingEnabled()) notFound();
  const customer = await getCustomerSession();
  const admin = await getAdminSession();
  if (!customer && !admin) redirect("/dashboard/login");
  const params = await searchParams;
  const companyId = resolvePageCompanyId(customer, admin, params?.companyId);
  const permissionsOn = process.env.ROLE_PERMISSIONS_ENABLED === "true";
  const legacyCanConfirm = Boolean(customer && canManagePriceSheets(customer));
  const canView = !customer || gateByPermission(customer, "orders_fulfillment", legacyCanConfirm || customer.workspaceRole === "sales", permissionsOn);
  const canConfirm = legacyCanConfirm && gateByPermission(customer, "orders_fulfillment", true, permissionsOn);
  if (!companyId || !(isFeatureEnabled("PRICING", companyId) && isFeatureEnabled("STORE_ORDERING", companyId))) notFound();
  if (!canView) {
    if (!customer || !orderPushStaffScope(customer)) notFound();
    return <CustomerAppShell initialSidebar={customerSidebar(customer)} active="revenue" companyName={customer.companyName} title="주문 관리" workspaceRole={customer.workspaceRole}>
      <p role="status" className="maju-section-card p-4">주문 관리 권한이 없습니다.</p>
    </CustomerAppShell>;
  }
  const preview = Boolean(admin && !customer);
  return <CustomerAppShell initialSidebar={customerSidebar(customer)} active="revenue" companyName={customer?.companyName || "선택 고객사"} mode={preview ? "admin-preview" : "customer"} previewCompanyId={preview ? companyId : undefined} title="주문 관리" userName={customer?.name || admin?.name} workspaceRole={customer?.workspaceRole}>
    <main className="w-full lg:p-4">
      {/* 서버와 같은 권한 계산을 쓴다. 조회 전용 계정과 MAJU 관리자 미리보기는 확인할 수 없다. */}
      <OrderInboxWorkspace canConfirm={canConfirm} canManageSales={customer ? customerHasCapability(customer, "manage_sales") : Boolean(admin)} companyId={companyId}
        initialOrderId={Array.isArray(params?.orderId) ? "" : params?.orderId}
        initialPeriod={params?.period} initialBasis={params?.basis} initialFrom={params?.from} initialTo={params?.to}
        deliveryPhotosEnabled={Boolean(customer && isFeatureEnabled("DELIVERY_ORDER_PHOTOS", companyId))}
        fulfillmentEnabled={orderFulfillmentEnabled(companyId)} listExportEnabled={orderListExportEnabled(companyId)} preview={preview}
        printPreferenceAccountId={customer?.userId || customer?.email || ""} />
    </main>
  </CustomerAppShell>;
}
