import { getCustomerSession, customerHasCapability } from "@/lib/auth";
import { NewLeadSheet } from "@/components/mobile/new-lead-sheet";
import { MobileSalesPage } from "../mobile-sales-page";
export default async function Page() {
  const session = await getCustomerSession();
  return <>
    <MobileSalesPage page="leads" />
    {session && customerHasCapability(session, "manage_customers") && <NewLeadSheet key={session.companyId} companyId={session.companyId} />}
  </>;
}
