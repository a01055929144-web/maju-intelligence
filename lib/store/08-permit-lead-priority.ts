import { computeLeadPriorityBonus, type LeadSearchStatus } from "../../domains/lead/lead-score";
import { isFeatureEnabled } from "../feature-flags";
import { supabaseRequest } from "./00-core";

type PriorityLead = {
  id: string;
  googlePlaceUrl?: string;
  instagramUrl?: string;
  kakaoMatchAttempted?: boolean;
  kakaoPlaceUrl?: string;
  keywordVolume?: number;
  naverPlaceUrl?: string;
  openDate?: string;
  permitDate?: string;
};

type InstagramSearchRow = { lead_id: string; result: { candidates?: unknown[] } | null };
type LoadInstagramRows = (companyId: string, leadIds: string[]) => Promise<InstagramSearchRow[]>;

async function loadInstagramRows(companyId: string, leadIds: string[]) {
  const batches = Array.from({ length: Math.ceil(leadIds.length / 100) }, (_, index) => leadIds.slice(index * 100, index * 100 + 100));
  return (await Promise.all(batches.map((ids) => supabaseRequest<InstagramSearchRow[]>(
    `lead_bulk_enrichment_items?select=lead_id,result&company_id=eq.${encodeURIComponent(companyId)}&lead_id=in.(${ids.join(",")})&action=eq.instagram_candidates&status=eq.succeeded&order=finished_at.desc&limit=${ids.length * 2}`
  ).catch(() => [])))).flat();
}

export async function attachPermitLeadPrioritySignals<T extends PriorityLead>(
  companyId: string,
  leads: T[],
  loadRows: LoadInstagramRows = loadInstagramRows
) {
  const visitEnabled = isFeatureEnabled("LEAD_VISIT_NEEDED_PRIORITY", companyId);
  const newStoreEnabled = isFeatureEnabled("LEAD_NEW_STORE_PRIORITY", companyId);
  if (!visitEnabled && !newStoreEnabled) return leads;

  const instagramByLead = new Map<string, LeadSearchStatus>();
  if (visitEnabled && leads.length) {
    for (const row of await loadRows(companyId, leads.map((lead) => lead.id))) {
      if (!instagramByLead.has(row.lead_id)) instagramByLead.set(row.lead_id, row.result?.candidates?.length ? "found" : "not_found");
    }
  }

  return leads.map((lead) => {
    const searched = lead.kakaoMatchAttempted === true;
    const priority = computeLeadPriorityBonus({
      newStoreBonusEnabled: newStoreEnabled,
      openDate: lead.openDate,
      permitDate: lead.permitDate,
      searchStatuses: visitEnabled ? {
        instagram: lead.instagramUrl ? "found" : instagramByLead.get(lead.id) || "not_searched",
        place: lead.naverPlaceUrl || lead.kakaoPlaceUrl ? "found" : searched ? "not_found" : "not_searched",
        // Kakao place matching does not prove that a web search completed. Until the
        // enrichment result records a distinct web-search outcome, preserve unknown
        // results as not_searched instead of creating a false visit-needed signal.
        web: lead.googlePlaceUrl || (lead.keywordVolume || 0) > 0 ? "found" : "not_searched"
      } : undefined,
      visitNeededBonusEnabled: visitEnabled
    });
    return {
      ...lead,
      newStoreAgeDays: priority.newStoreAgeDays,
      priorityBonus: priority.bonus || undefined,
      priorityReasons: priority.reasons.length ? priority.reasons : undefined,
      visitNeeded: priority.visitNeeded || undefined
    };
  });
}
