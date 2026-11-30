import { notFound, redirect } from "next/navigation";
import { getCustomerSession } from "@/lib/auth";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { orderPushEnabled } from "@/lib/order-push";
import { CustomerAppShell } from "@/components/customer-app-shell";
import { OrderPushSettings } from "@/components/order-push-settings";

export const dynamic = "force-dynamic";
export default async function OrderNotificationsPage() {
  const session = await getCustomerSession();
  // Match /orders page access. Subscription API still requires a real user ID + active membership.
  if (!session) redirect("/dashboard/login");
  if (!orderPushEnabled(session.companyId) || (!canManagePriceSheets(session) && session.workspaceRole !== "sales")) notFound();
  return <CustomerAppShell active="revenue" companyName={session.companyName} title="주문 알림 설정" workspaceRole={session.workspaceRole}>
    <OrderPushSettings />
  </CustomerAppShell>;
}
