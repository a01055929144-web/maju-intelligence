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

export async function readStoreBenefits(companyId: string, storeAccountId: string) {
  const allowed = (process.env.STORE_ADS_COMPANY_IDS ?? "").split(",").map(id => id.trim());
  const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  if (!allowed.includes(companyId) || !uuid.test(companyId) || !uuid.test(storeAccountId)) return [];
  const member = await getStoreMemberContext({ companyId, storeAccountId });
  if (!member || member.companyId !== companyId || member.storeAccountId !== storeAccountId) return [];

  const [account] = await supabaseRequest<{ store_profiles: Profile }[]>(
    "store_accounts?select=store_profiles!inner(base_address,administrative_dong)" +
    `&company_id=eq.${encodeURIComponent(companyId)}&id=eq.${encodeURIComponent(storeAccountId)}` +
    "&status=eq.active&business_status=in.(active,registration_pending)&store_profiles.status=eq.active&limit=1"
  );
  const profile = account?.store_profiles;
  if (!profile?.base_address) return [];
  const { administrativeArea, administrativeSubarea } = extractLeadAdministrativeAreas(profile.base_address);
  const district = administrativeSubarea || administrativeArea;
  if (!district) return [];
  const now = encodeURIComponent(new Date().toISOString());
  const benefits = await supabaseRequest<Benefit[]>(
    "ad_store_benefits?select=id,title,partner_label,ad_region_groups!inner(districts,all_dongs,dong_pairs,company_ids)" +
    `&enabled=eq.true&approved_at=not.is.null&approved_by=not.is.null&starts_at=lte.${now}&ends_at=gt.${now}` +
    `&ad_region_groups.or=(company_ids.eq.{},company_ids.cs.{${encodeURIComponent(companyId)}})&order=starts_at.desc,id.asc`
  );
  return benefits.filter(({ ad_region_groups: group }) =>
    (!group.company_ids.length || group.company_ids.includes(companyId)) &&
    group.districts.includes(district) &&
    (group.all_dongs || Boolean(profile.administrative_dong && group.dong_pairs.includes(`${district}/${profile.administrative_dong}`)))
  ).map(({ id, title, partner_label }) => ({ id, title, partnerLabel: partner_label }));
}
