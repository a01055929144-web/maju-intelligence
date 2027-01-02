import "server-only";
import { kstDateKey } from "@/domains/shared/kst-date";
import { publicCategories, type PublicMembership } from "@/domains/partner/public-menu";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";
import type { Region } from "@/lib/store-ads";

export type BenefitMember = { id: string; name: string; category: string; region: string; groupIds: string[] };
export type UnlinkedBenefit = { id: string; title: string; partner_label: string; region_group_id: string };

export async function benefitMembers(groups: Region[]) {
  const today = kstDateKey(new Date());
  const rows = await supabaseRequest<PublicMembership[]>(
    "partner_memberships?select=id,company_id,category,region,companies(name)&status=eq.active" +
    `&starts_on=lte.${today}&or=(ends_on.is.null,ends_on.gte.${today})&order=region,category,id`
  );
  return rows.flatMap((row): BenefitMember[] => {
    const name = row.companies?.name?.trim();
    if (!name || !row.id || !isFeatureEnabled("PARTNER_NETWORK", row.company_id) ||
      !Object.hasOwn(publicCategories, row.category)) return [];
    const groupIds = groups.filter(g => g.all_dongs &&
      (!g.company_ids.length || g.company_ids.includes(row.company_id)) &&
      (row.category === "ads" && row.region === "*" || g.districts.includes(row.region))).map(g => g.id);
    return [{ id: row.id, name, category: publicCategories[row.category as keyof typeof publicCategories],
      region: row.region === "*" ? "전국" : row.region, groupIds }];
  });
}

export async function unlinkedBenefits() {
  return supabaseRequest<UnlinkedBenefit[]>(
    "ad_store_benefits?select=id,title,partner_label,region_group_id&partner_membership_id=is.null&order=created_at.desc,id"
  );
}
