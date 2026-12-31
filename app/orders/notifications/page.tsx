import { customerSidebar } from "@/lib/customer-sidebar";
import { notFound, redirect } from "next/navigation";
import { getCustomerSession } from "@/lib/auth";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { orderPushEnabled, orderPushStaffScope } from "@/lib/order-push";
import { CustomerAppShell } from "@/components/customer-app-shell";
import { OrderPushSettings } from "@/components/order-push-settings";
import { gateByPermission } from "@/domains/organization/permission-gate";

export const dynamic = "force-dynamic";
export default async function OrderNotificationsPage() {
  const session = await getCustomerSession();
  if (!session) redirect("/dashboard/login");
  const legacyCanView = canManagePriceSheets(session) || session.workspaceRole === "sales";
  const legacyPageOnly = !session.userId && gateByPermission(session, "orders_fulfillment", legacyCanView, process.env.ROLE_PERMISSIONS_ENABLED === "true");
  if (!orderPushStaffScope(session) && !(legacyPageOnly && orderPushEnabled(session.companyId))) notFound();
  return <CustomerAppShell initialSidebar={customerSidebar(session)} active="revenue" companyName={session.companyName} title="주문 알림 설정" workspaceRole={session.workspaceRole}>
    <OrderPushSettings />
  </CustomerAppShell>;
}
