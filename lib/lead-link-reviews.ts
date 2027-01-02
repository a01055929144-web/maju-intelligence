import { supabaseRequest } from "@/lib/store/00-core";

export type LeadLinkReview = {
  reviewType: "store_signup_review" | "customer_link_review";
  customerId: string | null;
  customerName: string;
  storeAccountId: string | null;
  blockedReason: string | null;
  candidates: Array<{ id: string; name: string; address: string; status: string; latitude: number | null; longitude: number | null }>;
};

export class LeadLinkReviewError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export function leadLinkReviewsEnabled(companyId: string) {
  return (process.env.FEATURE_LEAD_LINK_REVIEWS_COMPANY_IDS || "").split(",").map((value) => value.trim()).filter(Boolean).includes(companyId);
}

function rpcMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export async function listLeadLinkReviews(companyId: string): Promise<LeadLinkReview[]> {
  return supabaseRequest<LeadLinkReview[]>("rpc/list_lead_link_reviews_v1", {
    method: "POST",
    body: JSON.stringify({ p_company: companyId }),
  });
}

export async function resolveLeadLinkReview(companyId: string, leadId: string, customerId: string, actor: { userId?: string; name: string }) {
  try {
    return await supabaseRequest<Array<{ lead_id: string; customer_id: string; review_type: string }>>("rpc/resolve_lead_link_review_v1", {
      method: "POST",
      body: JSON.stringify({
        p_actor_name: actor.name,
        p_actor_user: actor.userId || null,
        p_company: companyId,
        p_customer: customerId,
        p_lead: leadId,
      }),
    });
  } catch (error) {
    const message = rpcMessage(error);
    if (message.includes("lead_link_review_conflict")) throw new LeadLinkReviewError("이미 다른 거래처에 연결된 리드입니다.", 409);
    if (message.includes("lead_link_review_ambiguous_customer")) throw new LeadLinkReviewError("동명 거래처가 있어 안전하게 연결할 수 없습니다.", 409);
    if (message.includes("lead_link_review_not_found")) throw new LeadLinkReviewError("이미 처리되었거나 확인할 수 없는 연결 후보입니다.", 404);
    throw error;
  }
}


export async function readLeadCustomerLinks(companyId: string, filter: { leadId: string } | { customerId: string }) {
  const leadId = "leadId" in filter ? filter.leadId : null;
  const customerId = "customerId" in filter ? filter.customerId : null;
  try {
    return await supabaseRequest<{lead_id:string;customer_id:string}[]>("rpc/read_lead_customer_links_v2", {
      method: "POST", body: JSON.stringify({ p_company: companyId, p_lead: leadId, p_customer: customerId }),
    });
  } catch (error) {
    if (!rpcMessage(error).includes("PGRST202")) throw error;
    const where = leadId ? "id=eq." + encodeURIComponent(leadId) : "matched_customer_id=eq." + encodeURIComponent(customerId!);
    return supabaseRequest<{lead_id:string;customer_id:string}[]>(
      "business_permit_leads?select=lead_id:id,customer_id:matched_customer_id&company_id=eq." + encodeURIComponent(companyId)
      + "&merged_into_lead_id=is.null&matched_customer_id=not.is.null&" + where + "&order=id");
  }
}

export async function leadCustomerChoices(companyId: string, leadId: string) {
  try {
    return await supabaseRequest<{customer_id:string;customer_name:string;linked:boolean}[]>("rpc/lead_customer_candidates_v2", {
      method:"POST", body:JSON.stringify({p_company:companyId,p_lead:leadId}),
    });
  } catch (error) {
    if (rpcMessage(error).includes("PGRST202")) return null;
    throw error;
  }
}

export async function linkLeadCustomers(companyId: string, leadId: string, customerIds: string[], actor: { userId?: string; name: string }) {
  try {
    return await supabaseRequest<number>("rpc/link_lead_customers_v2", {
      method:"POST", body:JSON.stringify({p_company:companyId,p_lead:leadId,p_customers:customerIds,
        p_actor_user:actor.userId || null,p_actor_name:actor.name}),
    });
  } catch (error) {
    const message = rpcMessage(error);
    if (message.includes("PGRST202")) throw new LeadLinkReviewError("복수 연결이 준비되지 않았습니다.",404);
    if (/lead_link_review_conflict|lead_link_review_not_found|23505/.test(message)) {
      throw new LeadLinkReviewError("같은 회사와 사업자번호의 거래처인지 다시 확인하세요.",409);
    }
    throw error;
  }
}

/** 권한 검사를 마친 회사의 확정 연결만 역방향으로 조회한다. */
export async function linkedBusinessNames(companyId: string, filter: { leadId: string } | { customerId: string }) {
  const links = await readLeadCustomerLinks(companyId, filter);
  const fromLead = "leadId" in filter;
  const ids = Array.from(new Set(links.filter(link => fromLead ? link.lead_id === filter.leadId : link.customer_id === filter.customerId)
    .map(link => fromLead ? link.customer_id : link.lead_id)));
  if (!ids.length) return [];
  const source = fromLead ? "normalized_customers?select=id,name:customer_name&duplicate_of=is.null" : "business_permit_leads?select=id,name:business_name&merged_into_lead_id=is.null";
  const names = new Map<string, string>();
  for (let offset = 0; offset < ids.length; offset += 50) {
    const group = ids.slice(offset, offset + 50);
    const rows = await supabaseRequest<{ id: string; name: string | null }[]>(
      source + "&company_id=eq." + encodeURIComponent(companyId) + "&id=in.(" + group.map(encodeURIComponent).join(",") + ")"
    );
    for (const row of rows) if (group.includes(row.id)) names.set(row.id, row.name?.trim() || "이름 미등록");
  }
  return Array.from(names.values());
}
