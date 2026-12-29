import { isIsoDate, kstDateKey } from "../../domains/shared/kst-date";

export type SalesDrop = {
  companyId: string;
  stopId: string;
  leadId: string;
  staffId: string | null;
  routeDate: string;
  completedAt: string;
  stopType: string;
  status: string;
};

export type LeadReaction = {
  companyId: string;
  leadId: string;
  kind: "qr_inquiry" | "store_signup";
  occurredAt: string;
};

export type LeadCustomer = { companyId: string; leadId: string; customerId: string };
export type CustomerOrder = {
  companyId: string;
  customerId: string;
  orderId: string;
  status: string;
  submittedAt: string;
};

export type LeadDropCounts = { dropped: number; inquiries: number; signups: number; firstOrders: number };
export type StaffDayCounts = LeadDropCounts & { staffId: string | null; routeDate: string };
export type LeadDropFunnel = { totals: LeadDropCounts; directSignups: number; byStaffDate: StaffDayCounts[] };

const VALID_ORDER_STATUSES = new Set(["submitted", "received", "in_delivery", "delivered"]);
const timestamp = (value: string) => Date.parse(value);

/**
 * Common company QR has no employee or stop identifier. Attribute each linked lead reaction
 * to its latest completed sales stop before that reaction, once per lead and stage.
 * The caller supplies historical stops as well as the selected period to distinguish direct signup.
 * It maps persisted lead_actions QR inquiry/store_signup rows into LeadReaction.
 */
export function buildLeadDropFunnel(
  companyId: string,
  period: { from: string; to: string },
  input: { drops: SalesDrop[]; reactions: LeadReaction[]; links: LeadCustomer[]; orders: CustomerOrder[] },
): LeadDropFunnel {
  if (!isIsoDate(period.from) || !isIsoDate(period.to) || period.from > period.to) throw new Error("Invalid funnel period");

  const seenStops = new Set<string>();
  const completedDrops = input.drops.filter((drop) => {
    if (drop.companyId !== companyId || drop.stopType !== "sales" || drop.status !== "completed" ||
      !isIsoDate(drop.routeDate) ||
      !Number.isFinite(timestamp(drop.completedAt)) || seenStops.has(drop.stopId)) return false;
    seenStops.add(drop.stopId);
    return true;
  });
  const firstDropAt = new Map<string, number>();
  for (const drop of completedDrops) {
    const at = timestamp(drop.completedAt);
    firstDropAt.set(drop.leadId, Math.min(firstDropAt.get(drop.leadId) ?? Infinity, at));
  }
  const drops = completedDrops.filter((drop) => drop.routeDate >= period.from && drop.routeDate <= period.to)
    .sort((a, b) => timestamp(b.completedAt) - timestamp(a.completedAt) || a.stopId.localeCompare(b.stopId));

  const groups = new Map<string, { staffId: string | null; routeDate: string; dropped: Set<string>; inquiries: Set<string>; signups: Set<string>; firstOrders: Set<string> }>();
  const droppedLeads = new Set<string>();
  const dropsByLead = new Map<string, SalesDrop[]>();
  for (const drop of drops) {
    droppedLeads.add(drop.leadId);
    const visits = dropsByLead.get(drop.leadId) ?? [];
    visits.push(drop);
    dropsByLead.set(drop.leadId, visits);
    const key = `${drop.routeDate}\0${drop.staffId ?? ""}`;
    let group = groups.get(key);
    if (!group) {
      group = { staffId: drop.staffId, routeDate: drop.routeDate, dropped: new Set(), inquiries: new Set(), signups: new Set(), firstOrders: new Set() };
      groups.set(key, group);
    }
    group.dropped.add(drop.leadId);
  }

  const groupFor = (leadId: string, at: number) => {
    const drop = dropsByLead.get(leadId)?.find((candidate) => timestamp(candidate.completedAt) <= at);
    return drop ? groups.get(`${drop.routeDate}\0${drop.staffId ?? ""}`) : undefined;
  };
  const inquiryLeads = new Set<string>();
  const signupLeads = new Set<string>();
  const directSignups = new Set<string>();
  const signupAt = new Map<string, number>();
  const reactions = input.reactions.filter((reaction) => reaction.companyId === companyId && Number.isFinite(timestamp(reaction.occurredAt)))
    .sort((a, b) => timestamp(a.occurredAt) - timestamp(b.occurredAt));
  for (const reaction of reactions) {
    const at = timestamp(reaction.occurredAt);
    const group = groupFor(reaction.leadId, at);
    if (reaction.kind === "qr_inquiry") {
      if (group && !inquiryLeads.has(reaction.leadId)) {
        group.inquiries.add(reaction.leadId);
        inquiryLeads.add(reaction.leadId);
      }
    } else if (!signupAt.has(reaction.leadId)) {
      signupAt.set(reaction.leadId, at);
      if (group) {
        group.signups.add(reaction.leadId);
        signupLeads.add(reaction.leadId);
      } else if ((firstDropAt.get(reaction.leadId) ?? Infinity) > at && kstDateKey(at) >= period.from && kstDateKey(at) <= period.to) {
        directSignups.add(reaction.leadId);
      }
    }
  }

  const firstOrders = new Map<string, CustomerOrder>();
  for (const order of input.orders) {
    const at = timestamp(order.submittedAt);
    if (order.companyId !== companyId || !VALID_ORDER_STATUSES.has(order.status) || !Number.isFinite(at)) continue;
    const previous = firstOrders.get(order.customerId);
    if (!previous || at < timestamp(previous.submittedAt) || (at === timestamp(previous.submittedAt) && order.orderId < previous.orderId))
      firstOrders.set(order.customerId, order);
  }
  const customersByLead = new Map<string, Set<string>>();
  const leadsByCustomer = new Map<string, Set<string>>();
  for (const link of input.links) {
    if (link.companyId !== companyId) continue;
    const customers = customersByLead.get(link.leadId) ?? new Set<string>();
    customers.add(link.customerId);
    customersByLead.set(link.leadId, customers);
    const leads = leadsByCustomer.get(link.customerId) ?? new Set<string>();
    leads.add(link.leadId);
    leadsByCustomer.set(link.customerId, leads);
  }
  const orderedLeads = new Set<string>();
  for (const [leadId, customers] of Array.from(customersByLead)) {
    if (customers.size !== 1 || !signupLeads.has(leadId)) continue;
    const customerId = Array.from(customers)[0];
    if (leadsByCustomer.get(customerId)?.size !== 1) continue;
    const order = firstOrders.get(customerId);
    if (!order) continue;
    const at = timestamp(order.submittedAt);
    if (at < (signupAt.get(leadId) ?? Infinity)) continue;
    const group = groupFor(leadId, at);
    if (group) {
      group.firstOrders.add(leadId);
      orderedLeads.add(leadId);
    }
  }

  const byStaffDate = Array.from(groups.values()).map((group): StaffDayCounts => ({
    staffId: group.staffId, routeDate: group.routeDate, dropped: group.dropped.size,
    inquiries: group.inquiries.size, signups: group.signups.size, firstOrders: group.firstOrders.size,
  })).sort((a, b) => a.routeDate.localeCompare(b.routeDate) || (a.staffId ?? "").localeCompare(b.staffId ?? ""));
  return { totals: { dropped: droppedLeads.size, inquiries: inquiryLeads.size, signups: signupLeads.size, firstOrders: orderedLeads.size }, directSignups: directSignups.size, byStaffDate };
}
