import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";
import { nextRecontactDate } from "@/domains/lead/recontact-rule";
import { kstToday } from "@/domains/shared/kst-date";
import { STANDARD_VISIT_RESULTS, type StandardVisitResult } from "@/domains/lead/visit-results";

export async function resolveRecontactAt(companyId: string, result: string | undefined, explicit: string | undefined) {
  if (explicit || !result || !STANDARD_VISIT_RESULTS.includes(result as StandardVisitResult)
    || !isFeatureEnabled("COMPANY_RECONTACT_RULES", companyId)) return explicit;
  const rows = await supabaseRequest<Array<{ days: number }>>(
    `company_recontact_rules?company_id=eq.${encodeURIComponent(companyId)}&result_key=eq.${encodeURIComponent(result)}&select=days&limit=1`);
  return nextRecontactDate(kstToday(), rows[0]?.days) || undefined;
}
