import { extractLeadAdministrativeAreas } from "../../domains/lead/lead-policy";
import {
  buildLeadDropFunnel,
  type CustomerOrder,
  type LeadCustomer,
  type LeadDropFunnel,
  type LeadReaction,
  type SalesDrop,
} from "./drop-funnel";

export type RegionalSalesDrop = SalesDrop & { driverNameSnapshot: string | null };
export type LeadLocation = {
  companyId: string;
  leadId: string;
  address: string | null;
  administrativeArea: string | null;
  administrativeSubarea: string | null;
};
export type RegionalLeadDropFunnel = {
  totals: LeadDropFunnel;
  regions: Array<{
    district: string | null;
    neighborhood: string | null;
    funnel: LeadDropFunnel;
    byStaffDate: Array<LeadDropFunnel["byStaffDate"][number] & { driverNameSnapshot: string | null }>;
  }>;
};

const clean = (value: string | null | undefined) => value?.trim().replace(/\s+/g, " ") || null;

function locationOf(lead: LeadLocation | undefined) {
  if (!lead) return { district: null, neighborhood: null };
  const extracted = extractLeadAdministrativeAreas(lead.address);
  const district = clean(lead.administrativeSubarea) || clean(extracted.administrativeSubarea) ||
    clean(lead.administrativeArea) || clean(extracted.administrativeArea);
  const addressParts = clean(lead.address)?.replace(/[(),]/g, " ").split(/\s+/) ?? [];
  const districtName = district?.split(" ").at(-1);
  const districtIndex = districtName ? addressParts.findIndex((part) => part === districtName) : -1;
  const candidate = districtIndex < 0 ? null : addressParts[districtIndex + 1];
  const neighborhood = candidate && /(?:동|읍|면)$/.test(candidate) ? candidate : null;
  return { district, neighborhood };
}

/** Split the existing lead-based funnel by a lead's district and neighborhood, without changing its stage rules. */
export function buildRegionalLeadDropFunnel(
  companyId: string,
  period: { from: string; to: string },
  input: {
    drops: RegionalSalesDrop[];
    reactions: LeadReaction[];
    links: LeadCustomer[];
    orders: CustomerOrder[];
    leads: LeadLocation[];
  },
): RegionalLeadDropFunnel {
  const totals = buildLeadDropFunnel(companyId, period, input);
  const locations = new Map<string, LeadLocation>();
  for (const lead of input.leads.filter((item) => item.companyId === companyId)) {
    const previous = locations.get(lead.leadId);
    const currentLocation = locationOf(lead);
    const previousLocation = locationOf(previous);
    const score = (value: typeof currentLocation) => Number(Boolean(value.district)) + Number(Boolean(value.neighborhood));
    if (!previous || score(currentLocation) > score(previousLocation) ||
      (score(currentLocation) === score(previousLocation) &&
        JSON.stringify(currentLocation) < JSON.stringify(previousLocation))) locations.set(lead.leadId, lead);
  }

  const buckets = new Map<string, { district: string | null; neighborhood: string | null; leadIds: Set<string> }>();
  for (const leadId of Array.from(new Set([
    ...input.drops.filter((item) => item.companyId === companyId).map((item) => item.leadId),
    ...input.reactions.filter((item) => item.companyId === companyId).map((item) => item.leadId),
  ]))) {
    const location = locationOf(locations.get(leadId));
    const key = `${location.district ?? ""}\0${location.neighborhood ?? ""}`;
    const bucket = buckets.get(key) ?? { ...location, leadIds: new Set<string>() };
    bucket.leadIds.add(leadId);
    buckets.set(key, bucket);
  }

  const regions = Array.from(buckets.values()).flatMap((bucket) => {
    const drops = input.drops.filter((item) => item.companyId === companyId && bucket.leadIds.has(item.leadId));
    const reactions = input.reactions.filter((item) => item.companyId === companyId && bucket.leadIds.has(item.leadId));
    // Keep all company links so an order shared by leads in different regions stays ambiguous.
    const funnel = buildLeadDropFunnel(companyId, period, { drops, reactions, links: input.links, orders: input.orders });
    if (!funnel.directSignups && !Object.values(funnel.totals).some(Boolean)) return [];
    const names = new Map<string, { at: number; stopId: string; name: string }>();
    for (const drop of drops) {
      const name = clean(drop.driverNameSnapshot);
      if (!name || drop.stopType !== "sales" || drop.status !== "completed" ||
        drop.routeDate < period.from || drop.routeDate > period.to) continue;
      const at = Date.parse(drop.completedAt);
      if (!Number.isFinite(at)) continue;
      const key = `${drop.routeDate}\0${drop.staffId ?? ""}`;
      const previous = names.get(key);
      if (!previous || at > previous.at || (at === previous.at && drop.stopId > previous.stopId))
        names.set(key, { at, stopId: drop.stopId, name });
    }
    return [{ district: bucket.district, neighborhood: bucket.neighborhood, funnel,
      byStaffDate: funnel.byStaffDate.map((row) => ({ ...row,
        driverNameSnapshot: names.get(`${row.routeDate}\0${row.staffId ?? ""}`)?.name ?? null })) }];
  }).sort((a, b) => (a.district ?? "").localeCompare(b.district ?? "") ||
    (a.neighborhood ?? "").localeCompare(b.neighborhood ?? ""));
  return { totals, regions };
}
