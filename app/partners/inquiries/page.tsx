import { notFound, redirect } from "next/navigation";
import { CustomerAppShell } from "@/components/customer-app-shell";
import { StoreInquiryList } from "@/components/store-inquiry-list";
import { storeInquiryEnabled } from "@/lib/store-inquiry-feature";
import { customerHasCapability, getCustomerSession } from "@/lib/auth";
import { customerSidebar } from "@/lib/customer-sidebar";

export default async function StoreInquiriesPage() {
  const customer = await getCustomerSession();
  if (!customer) redirect("/dashboard/login");
  if (!storeInquiryEnabled(customer.companyId) || !customerHasCapability(customer, "manage_sales")) notFound();
  return <CustomerAppShell initialSidebar={customerSidebar(customer)} active="sales-contacts" companyName={customer.companyName}
    mode="customer" title="매장 문의" userName={customer.name} workspaceRole={customer.workspaceRole}>
    <main className="mx-auto w-full max-w-4xl px-4 py-4"><StoreInquiryList inbox key={customer.companyId} /></main>
  </CustomerAppShell>;
}
