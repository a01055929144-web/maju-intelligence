import "server-only";
import { getAdminSession } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";
import { isId } from "@/domains/pricing/document";

async function collectionActor(company: string) {
  const admin = await getAdminSession();
  return admin?.role === "super_admin" && !!admin.userId && isId(company)
    && company === process.env.FEATURE_PROFILE_REFERENCE_COMPANY_ID
    && isFeatureEnabled("PARTNER_NETWORK", company) && isFeatureEnabled("PARTNER_COLLECTION", company) ? admin.userId : null;
}

export async function collectionAllowed(company: string) {
  return !!await collectionActor(company);
}

export async function collectReceipts(company: string) {
  const actor = await collectionActor(company);
  if (!actor) return "off";
  try {
    const count = await supabaseRequest<number | null>("rpc/collect_partner_receipts_v1", {
      method: "POST", headers: { "x-p3-actor": actor }, body: JSON.stringify({ p_company: company }),
    });
    if (count === null) return "off";
    return Number.isSafeInteger(count) && count >= 0 ? String(count) : "error";
  } catch (error) {
    return error instanceof Error && /PGRST202|42P01|42883|Supabase request failed: 404/.test(error.message) ? "off" : "error";
  }
}
