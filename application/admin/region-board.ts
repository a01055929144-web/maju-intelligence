import { getAdminSession } from "@/lib/auth";
import { allRows } from "@/lib/all-rows";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";
import { kstDateKey } from "@/domains/shared/kst-date";
import { KOREAN_ADMINISTRATIVE_AREAS, KOREAN_PROVINCES } from "@/lib/korean-administrative-areas";
import type { Membership } from "@/domains/partner/membership";

export type Assignment = { company_id: string; label: string };
export type RegionMember = Pick<Membership, "company_id" | "region" | "category">;
export const fields = ["general", "seafood", "meat", "liquor", "oil"] as const;

const aliases: Record<string, string> = {
  충북: "충청북도", 충남: "충청남도", 전남: "전라남도", 경북: "경상북도", 경남: "경상남도",
};

function territory(label: string) {
  const [first, second] = label.trim().split(/\s+/);
  const province = KOREAN_PROVINCES.find(name => name === first || name === aliases[first] || name.slice(0, 2) === first) || "";
  if (!province) return { province, area: "지역 미확인", district: "" };
  const district = second && KOREAN_ADMINISTRATIVE_AREAS[province].includes(second) ? province + " " + second : "";
  return { province, area: district || (second ? province + " (시군구 미확인)" : province), district };
}

export function regionBoard(assignments: Assignment[], members: RegionMember[], names: ReadonlyMap<string, string>, companyId?: string) {
  const coverage = new Map<string, Set<string>>();
  const districts = new Map<string, Map<string, string>>();
  const selected = new Set<string>();
  const label = (id: string) => names.get(id) || "이름 미확인";
  for (const row of assignments) {
    const { area, district } = territory(row.label);
    if (!companyId || companyId === row.company_id) selected.add(area);
    if (!coverage.has(area)) coverage.set(area, new Set());
    coverage.get(area)!.add(row.company_id);
    if (district && !districts.has(district)) districts.set(district, new Map());
  }
  let advertising = "";
  for (const member of members) {
    if (member.category === "ads") {
      advertising = label(member.company_id);
      continue;
    }
    const area = member.region.trim().replace(/\s+/g, " ");
    if (!districts.has(area)) districts.set(area, new Map());
    districts.get(area)!.set(member.category, label(member.company_id));
  }
  const slots = Array.from(districts, ([area, entries]) => ({
    area, province: territory(area).province,
    occupants: Object.fromEntries(fields.map(field => [field, entries.get(field) || ""])),
    vacant: entries.size === 0,
  })).filter(row => !companyId || selected.has(row.area)).sort((a, b) => a.area.localeCompare(b.area, "ko"));
  const byArea = new Map(slots.map(row => [row.area, row]));
  const companies = Array.from(coverage).flatMap(([area, ids]) => Array.from(ids)
    .filter(id => !companyId || id === companyId)
    .map(id => ({
      companyId: id, key: JSON.stringify([id, area]), company: label(id), area, province: territory(area).province,
      count: area === "지역 미확인" || area.includes("시군구 미확인") ? 0 : ids.size,
      slot: byArea.get(area),
    }))).sort((a, b) => b.count - a.count || a.company.localeCompare(b.company, "ko") || a.area.localeCompare(b.area, "ko"));
  return { companies, slots, advertising };
}

function read<T>(path: string) {
  return allRows<T>(url => supabaseRequest<T[]>(url), path).catch(() => null);
}

export async function getRegionBoard(companyId?: string) {
  if (!await getAdminSession()) return null;
  const asOf = new Date().toISOString();
  const today = kstDateKey(new Date(asOf));
  const [companies, areas] = await Promise.all([
    read<{ id: string; name: string }>("companies?select=id,name&order=id"),
    read<Assignment>("company_lead_search_regions?select=company_id,label&area_kind=eq.assigned&order=company_id,id"),
  ]);
  const ids = companies?.filter(c => isFeatureEnabled("PARTNER_NETWORK", c.id)).map(c => c.id) || [];
  const members = ids.length ? await read<RegionMember>(
    `partner_memberships?select=company_id,region,category&company_id=in.(${ids.join(",")})&status=eq.active&starts_on=lte.${today}&or=(ends_on.is.null,ends_on.gte.${today})&order=region,category,id`
  ) : [];
  const names = new Map((companies || []).map(c => [c.id, c.name]));
  const board = regionBoard(areas || [], members || [], names, companyId);
  const coverageState = !areas || !companies ? "error" : "ok";
  const partnerState = !companies ? "error" : !ids.length ? "off" : !members || !areas ? "error" : "on";
  return { ...board, asOf, coverageState, partnerState } as const;
}
