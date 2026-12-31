import { customerSidebar } from "@/lib/customer-sidebar";
import { notFound, redirect } from "next/navigation";
import { CustomerAppShell } from "@/components/customer-app-shell";
import { FixedItemsImportWorkspace } from "@/components/fixed-items-import-workspace";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { getCustomerSession } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";

export const dynamic = "force-dynamic";

export default async function FixedItemsImportPage() {
  const session = await getCustomerSession();
  if (!session) redirect("/dashboard/login");
  if (!canManagePriceSheets(session) || !isFeatureEnabled("CUSTOMER_FIXED_ITEMS", session.companyId)) notFound();
  return <CustomerAppShell initialSidebar={customerSidebar(session)} hideMobileTitle active="revenue" companyName={session.companyName} mode="customer" title="즐겨찾기 품목(★) 업로드" userName={session.name} workspaceRole={session.workspaceRole}>
    <section className="w-full lg:p-4"><FixedItemsImportWorkspace /></section>
  </CustomerAppShell>;
}
