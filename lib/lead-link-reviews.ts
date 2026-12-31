import { supabaseRequest } from "@/lib/store/00-core";

export type LeadLinkReview = {
  reviewType: "store_signup_review" | "customer_link_review";
  customerId: string | null;
  customerName: string;
  storeAccountId: string | null;
  blockedReason: string | null;
  eligibleLeadIds?: string[];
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
  return supabaseRequest<LeadLinkReview[]>("rpc/list_lead_link_reviews_v2", {
    method: "POST",
    body: JSON.stringify({ p_company: companyId }),
  });
}

export async function resolveLeadLinkReview(companyId: string, leadId: string | string[], customerId: string, actor: { userId?: string; name: string }, candidateIds?: string[]) {
  try {
    return await supabaseRequest<Array<{ lead_id: string; customer_id: string; review_type: string }>>(Array.isArray(leadId) ? "rpc/resolve_lead_link_review_batch_v1" : "rpc/resolve_lead_link_review_v1", {
      method: "POST",
      body: JSON.stringify({
        p_actor_name: actor.name,
        p_actor_user: actor.userId || null,
        p_company: companyId,
        p_customer: customerId,
        ...(Array.isArray(leadId) ? { p_leads: leadId, p_candidates: candidateIds } : { p_lead: leadId }),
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
