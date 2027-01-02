import { benefitMembers, unlinkedBenefits } from "./benefit-members";
import { supabaseRequest } from "@/lib/store";
import { extractLeadAdministrativeAreas } from "@/domains/lead/lead-policy";
import { AdGroups } from "./groups";
import { Approvals } from "./approvals";
import { RegisterBenefit } from "./register";
import type { Region, Offer } from "@/lib/store-ads";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { Settlement } from "./settlement";
async function Benefits() {
  const ids = (process.env.STORE_ADS_COMPANY_IDS ?? "").split(",").map(id => id.trim())
    .filter(id => /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id));
  const groups = await supabaseRequest<Region[]>("ad_region_groups?select=id,name,districts,all_dongs,dong_pairs,company_ids&order=created_at.desc,id");
  const companies = ids.length ? await supabaseRequest<{ id: string; name: string }[]>(
    "companies?select=id,name&id=in.(" + ids.join(",") + ")&order=name"
  ) : [];
  const areas = new Map<string, Set<string>>();
  for (const group of groups) {
    for (const district of group.districts) if (!areas.has(district)) areas.set(district, new Set());
    for (const pair of group.dong_pairs) {
      const [district, dong] = pair.split("/");
      areas.get(district)?.add(dong);
    }
  }
  if (companies.length) {
    for (let offset = 0; ; offset += 500) {
      const rows = await supabaseRequest<{ store_profiles: { base_address: string | null; administrative_dong: string | null } }[]>(
        "store_accounts?select=store_profiles!inner(base_address,administrative_dong)&status=eq.active&store_profiles.status=eq.active" +
        "&company_id=in.(" + companies.map(c => c.id).join(",") + ")&order=id&limit=500&offset=" + offset);
      if (!rows.length) break;
      for (const { store_profiles: profile } of rows) {
        if (!profile?.base_address) continue;
        const parts = extractLeadAdministrativeAreas(profile.base_address);
        const district = parts.administrativeSubarea || parts.administrativeArea;
        if (!district) continue;
        if (!areas.has(district)) areas.set(district, new Set());
        if (profile.administrative_dong) areas.get(district)?.add(profile.administrative_dong);
      }
    }
  }
  const choices = Object.fromEntries(Array.from(areas, ([key, values]) => [key, Array.from(values).sort()]));
  return <div className="mx-auto max-w-7xl space-y-5 p-4 text-[15px]">
      {!companies.length && <p role="status">매장 표시가 꺼져 있습니다. 허용된 회사가 없습니다.</p>}
      <Link className={buttonClass({variant:"outline",size:"touch"})} href="/admin/partners?tab=benefits&action=register">혜택 등록</Link>
      <AdGroups groups={groups} companies={companies} areas={choices} />
    </div>;
}
async function Review() {
  const groups = await supabaseRequest<Region[]>("ad_region_groups?select=id,name,districts,all_dongs,dong_pairs,company_ids&order=created_at.desc,id");
  const offers = await supabaseRequest<Offer[]>("ad_store_benefits?select=id,region_group_id,title,partner_label,unit_fee_krw,starts_at,ends_at,enabled,approved_at&order=created_at.desc,id");
  return <div className="mx-auto max-w-7xl space-y-5 p-4 text-[15px]">
      <Approvals offers={offers} groups={groups} />
    </div>;
}
async function Register() {
  const groups = await supabaseRequest<Region[]>("ad_region_groups?select=id,name,districts,all_dongs,dong_pairs,company_ids&order=created_at.desc,id");
  return <div className="mx-auto max-w-7xl space-y-5 p-4 text-[15px]">
      <RegisterBenefit groups={groups} members={await benefitMembers(groups)} unlinked={await unlinkedBenefits()} />
    </div>;
}

export async function BenefitPanel({ tab, action, settlement }: { tab: string; action?: string; settlement?: { from?: string; to?: string; companyId?: string; outcome?: string } }) {
  try {
    if (tab === "settlement") return await Settlement(settlement ?? {});
    if(tab==="approvals") return await Review();
    return action==="register" ? await Register() : await Benefits();
  } catch {
    return <p role="alert">제휴 정보를 불러오지 못했습니다.</p>;
  }
}
