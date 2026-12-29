import { supabaseRequest } from "../store/00-core";

const customerLeadRpc = "rpc/link_customer_lead_v2";

export function customerLeadLinkEnabled(companyId: string) {
  return Boolean(companyId && process.env.FEATURE_CUSTOMER_LEAD_LINK_COMPANY_IDS?.split(",").some(value => value.trim() === companyId));
}

export async function linkNewCustomers(companyId: string, ids: string[]) {
  if (!customerLeadLinkEnabled(companyId)) return;
  const unique = Array.from(new Set(ids.filter(Boolean)));
  for (let offset = 0; offset < unique.length; offset += 5) {
    await Promise.all(unique.slice(offset, offset + 5).map(async customerId => {
      try {
        await supabaseRequest(customerLeadRpc, {
          method: "POST",
          body: JSON.stringify({ p_company: companyId, p_customer: customerId })
        });
      } catch {
        console.warn("[customer-lead] 연결 실패");
      }
    }));
  }
}
