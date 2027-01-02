import { notFound, redirect } from "next/navigation";
import { CustomerAppShell } from "@/components/customer-app-shell";
import { ReferralInbox } from "@/components/partner/referral-inbox";
import { referralsEnabled } from "@/components/partner/referral-enabled";
import { customerHasCapability, getCustomerSession } from "@/lib/auth";
import { customerSidebar } from "@/lib/customer-sidebar";

// 12/31: 받은 상담함은 영업 링크 화면 안에만 있어서, 영업 링크·단가표가 없는 참여사(예: 광고대행)는 상담을 볼 수 없었다.
export default async function PartnerReferralsPage() {
  const customer = await getCustomerSession();
  if (!customer) redirect("/dashboard/login");
  if (!referralsEnabled(customer.companyId) || !customerHasCapability(customer, "manage_sales")) notFound();
  return <CustomerAppShell initialSidebar={customerSidebar(customer)} active="sales-contacts" companyName={customer.companyName}
    mode="customer" title="받은 상담" userName={customer.name} workspaceRole={customer.workspaceRole}>
    <main className="mx-auto w-full max-w-4xl px-4 py-4"><ReferralInbox key={customer.companyId} companyId={customer.companyId} /></main>
  </CustomerAppShell>;
}
