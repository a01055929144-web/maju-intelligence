import "server-only";
import { extractLeadAdministrativeArea } from "@/domains/lead/lead-policy";
import { isPartnerRegion } from "@/domains/partner/public-menu";
import { companySalesLinkCode } from "@/domains/pricing/company-sales-link";
import { kstDateKey } from "@/domains/shared/kst-date";
import { companyFeatures, isFeatureEnabled } from "@/lib/feature-flags";
import { getStoreMemberContext } from "@/lib/store/07-store-member-context";
import { supabaseRequest } from "@/lib/store";
import { readRegionalMenu } from "./read-public-menu";

const flag = companyFeatures.find((key: string) => key === "PARTNER_NETWORK");
export function storePartnersEnabled(companyId: string) {
  return !!flag && isFeatureEnabled(flag, companyId);
}

export async function readStoreMenu(companyId: string, storeAccountId: string) {
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  if (!flag || !uuid.test(companyId) || !uuid.test(storeAccountId) || !storePartnersEnabled(companyId)) return null;
  const member = await getStoreMemberContext({ companyId, storeAccountId });
  if (member?.companyId !== companyId || member.storeAccountId !== storeAccountId) return null;
  const [account] = await supabaseRequest<{ store_profiles: { base_address: string | null } }[]>(
    "store_accounts?select=store_profiles!inner(base_address)" +
    `&company_id=eq.${companyId}&id=eq.${storeAccountId}` +
    "&status=eq.active&business_status=in.(active,registration_pending)&store_profiles.status=eq.active&limit=1"
  );
  const district = extractLeadAdministrativeArea(account?.store_profiles?.base_address);
  if (!isPartnerRegion(district)) return null;
  const entries = await readRegionalMenu(companyId, kstDateKey(new Date()), flag, district);
  const entry = entries?.find(item => item.region === district);
  return entry ? { entry, code: companySalesLinkCode(companyId) } : null;
}
