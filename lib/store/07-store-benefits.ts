import "server-only";
import { extractLeadAdministrativeAreas } from "../../domains/lead/lead-policy";
import { supabaseRequest } from "../store";
import { getStoreMemberContext } from "./07-store-member-context";

type Profile = { base_address: string | null; administrative_dong: string | null };
type Benefit = {
  id: string;
  title: string;
  partner_label: string;
  ad_region_groups: { districts: string[]; all_dongs: boolean; dong_pairs: string[]; company_ids: string[] };
};

export function storeAdsEnabled(companyId: string) {
  const allowed = (process.env.STORE_ADS_COMPANY_IDS ?? "").split(",").map(id => id.trim());
  return Boolean(companyId && allowed.includes(companyId));
}

export async function readStoreBenefits(companyId: string, storeAccountId: string, verify = getStoreMemberContext) {
  return (await eligible(companyId, storeAccountId, verify))?.benefits ?? [];
}

async function eligible(companyId: string, storeAccountId: string, verify: typeof getStoreMemberContext) {
  const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  if (!storeAdsEnabled(companyId) || !uuid.test(companyId) || !uuid.test(storeAccountId)) return null;
  const member = await verify({ companyId, storeAccountId });
  if (!member || member.companyId !== companyId || member.storeAccountId !== storeAccountId) return null;

  const [account] = await supabaseRequest<{ store_profile_id: string; store_profiles: Profile }[]>(
    "store_accounts?select=store_profile_id,store_profiles!inner(base_address,administrative_dong)" +
    `&company_id=eq.${encodeURIComponent(companyId)}&id=eq.${encodeURIComponent(storeAccountId)}` +
    "&status=eq.active&business_status=in.(active,registration_pending)&store_profiles.status=eq.active&limit=1"
  );
  const profile = account?.store_profiles;
  if (!profile?.base_address || !account.store_profile_id) return null;
  const { administrativeArea, administrativeSubarea } = extractLeadAdministrativeAreas(profile.base_address);
  const district = administrativeSubarea || administrativeArea;
  if (!district) return null;
  const now = encodeURIComponent(new Date().toISOString());
  const benefits = await supabaseRequest<Benefit[]>(
    "ad_store_benefits?select=id,title,partner_label,ad_region_groups!inner(districts,all_dongs,dong_pairs,company_ids)" +
    `&enabled=eq.true&approved_at=not.is.null&approved_by=not.is.null&starts_at=lte.${now}&ends_at=gt.${now}` +
    `&ad_region_groups.or=(company_ids.eq.{},company_ids.cs.{${encodeURIComponent(companyId)}})&order=starts_at.desc,id.asc`
  );
  const visible = benefits.filter(({ ad_region_groups: group }) =>
    (!group.company_ids.length || group.company_ids.includes(companyId)) &&
    group.districts.includes(district) &&
    (group.all_dongs || Boolean(profile.administrative_dong && group.dong_pairs.includes(`${district}/${profile.administrative_dong}`)))
  ).map(({ id, title, partner_label }) => ({ id, title, partnerLabel: partner_label }));
  return { benefits: visible, profileId: account.store_profile_id };
}

export async function recordStoreBenefitEvent(companyId: string, storeAccountId: string, benefitId: string,
  kind: "impression" | "click" | "consultation", eventKey: string, verify = getStoreMemberContext) {
  const scope = await eligible(companyId, storeAccountId, verify);
  if (!scope?.benefits.some(item => item.id === benefitId)) return null;
  const data = { company_id: companyId, benefit_id: benefitId, store_profile_id: scope.profileId, kind, event_key: eventKey };
  try {
    await supabaseRequest("ad_store_events", { method: "POST", body: JSON.stringify(data) });
    return { ok: true, already: false };
  } catch (error) {
    if (!(error instanceof Error && error.message.startsWith("Supabase request failed: 409 ") && error.message.includes("23505"))) throw error;
    const key = kind === "consultation" ? "" : "&event_key=eq." + encodeURIComponent(eventKey);
    const [match] = await supabaseRequest<{ benefit_id: string }[]>(
      `ad_store_events?select=benefit_id&benefit_id=eq.${encodeURIComponent(benefitId)}&company_id=eq.${encodeURIComponent(companyId)}` +
      `&store_profile_id=eq.${encodeURIComponent(scope.profileId)}&kind=eq.${kind}${key}&limit=1`
    );
    if (!match) throw error;
    return { ok: true, already: true };
  }
}
