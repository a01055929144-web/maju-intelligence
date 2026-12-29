import { supabaseRequest } from "@/lib/store";
import { buildLeadDropFunnel, type LeadDropFunnel } from "./drop-funnel";
import { buildRegionalLeadDropFunnel, type RegionalLeadDropFunnel } from "./drop-funnel-region";

const PAGE_SIZE = 1000;
const MAX_ROWS = 100_000;
const q = encodeURIComponent;

export function dropFunnelEnabled(companyId: string) {
  return Boolean(companyId) && (process.env.FEATURE_DROP_FUNNEL_COMPANY_IDS || "")
    .split(",").some((id) => id.trim() === companyId);
}

async function readAll<T>(path: string): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; offset <= MAX_ROWS; offset += PAGE_SIZE) {
    const page = await supabaseRequest<T[]>(`${path}&limit=${PAGE_SIZE}&offset=${offset}`);
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
  throw new Error("drop_funnel_read_limit");
}

function chunks(values: string[], size = 100) {
  const result: string[][] = [];
  for (let offset = 0; offset < values.length; offset += size) result.push(values.slice(offset, offset + size));
  return result;
}

type StopRow = { company_id: string; id: string; lead_id: string; driver_member_id: string | null; driver_name_snapshot?: string | null; route_date: string; completed_at: string; stop_type: string; status: string };
type ActionRow = { company_id: string; lead_id: string; action_type: "qr_inquiry" | "store_signup"; created_at: string };
type LeadRow = { company_id: string; id: string; matched_customer_id: string | null; address?: string | null; administrative_area?: string | null; administrative_subarea?: string | null };
type OrderRow = { company_id: string; id: string; customer_id: string; status: string; submitted_at: string };

/** Read-only source adapter; every query is scoped to the authenticated company. */
async function readSources(companyId: string, period: { from: string; to: string }, region: boolean) {
  const company = q(companyId);
  const fromStart = new Date(Date.parse(`${period.from}T00:00:00Z`) - 9 * 60 * 60 * 1000).toISOString();
  const [stops, actions] = await Promise.all([
    // Direct signup needs visits before the selected cohort as well.
    readAll<StopRow>(`delivery_route_stops?select=company_id,id,lead_id,driver_member_id,route_date,completed_at,stop_type,status${region ? ",driver_name_snapshot" : ""}&company_id=eq.${company}&stop_type=eq.sales&status=eq.completed&lead_id=not.is.null&completed_at=not.is.null&route_date=lte.${q(period.to)}&order=id.asc`),
    readAll<ActionRow>(`lead_actions?select=company_id,lead_id,action_type,created_at&company_id=eq.${company}&action_type=in.(qr_inquiry,store_signup)&voided_at=is.null&created_at=gte.${q(fromStart)}&order=id.asc`),
  ]);
  const signupLeadIds = Array.from(new Set(actions.filter((action) => action.action_type === "store_signup").map((action) => action.lead_id)));
  const leadIds = region ? Array.from(new Set([...stops.map((stop) => stop.lead_id), ...actions.map((action) => action.lead_id)])) : signupLeadIds;
  const links: LeadRow[] = [];
  for (const ids of chunks(leadIds)) {
    links.push(...await supabaseRequest<LeadRow[]>(`business_permit_leads?select=company_id,id,matched_customer_id${region ? ",address,administrative_area,administrative_subarea" : ""}&company_id=eq.${company}&id=in.(${ids.map(q).join(",")})${region ? "" : "&matched_customer_id=not.is.null"}&limit=100`));
  }
  const customerIds = Array.from(new Set(links.flatMap((lead) => lead.matched_customer_id ? [lead.matched_customer_id] : [])));
  const orders: OrderRow[] = [];
  for (const ids of chunks(customerIds)) {
    orders.push(...await readAll<OrderRow>(`store_orders?select=company_id,id,customer_id,status,submitted_at&company_id=eq.${company}&customer_id=in.(${ids.map(q).join(",")})&status=in.(submitted,received,in_delivery,delivered)&order=id.asc`));
  }
  return { stops, actions, links, orders };
}

/** Existing response contract: no region metadata is read without groupBy=region. */
export async function readLeadDropFunnel(companyId: string, period: { from: string; to: string }): Promise<LeadDropFunnel> {
  const { stops, actions, links, orders } = await readSources(companyId, period, false);
  return buildLeadDropFunnel(companyId, period, {
    drops: stops.map((stop) => ({ companyId: stop.company_id, stopId: stop.id, leadId: stop.lead_id, staffId: stop.driver_member_id,
      routeDate: stop.route_date, completedAt: stop.completed_at, stopType: stop.stop_type, status: stop.status })),
    reactions: actions.map((action) => ({ companyId: action.company_id, leadId: action.lead_id,
      kind: action.action_type, occurredAt: action.created_at })),
    links: links.flatMap((lead) => lead.matched_customer_id ? [{ companyId: lead.company_id, leadId: lead.id, customerId: lead.matched_customer_id }] : []),
    orders: orders.map((order) => ({ companyId: order.company_id, customerId: order.customer_id,
      orderId: order.id, status: order.status, submittedAt: order.submitted_at })),
  });
}

export async function readRegionalLeadDropFunnel(companyId: string, period: { from: string; to: string }): Promise<RegionalLeadDropFunnel> {
  const { stops, actions, links, orders } = await readSources(companyId, period, true);
  return buildRegionalLeadDropFunnel(companyId, period, {
    drops: stops.map((stop) => ({ companyId: stop.company_id, stopId: stop.id, leadId: stop.lead_id, staffId: stop.driver_member_id,
      driverNameSnapshot: stop.driver_name_snapshot ?? null, routeDate: stop.route_date, completedAt: stop.completed_at,
      stopType: stop.stop_type, status: stop.status })),
    reactions: actions.map((action) => ({ companyId: action.company_id, leadId: action.lead_id,
      kind: action.action_type, occurredAt: action.created_at })),
    links: links.flatMap((lead) => lead.matched_customer_id ? [{ companyId: lead.company_id, leadId: lead.id, customerId: lead.matched_customer_id }] : []),
    orders: orders.map((order) => ({ companyId: order.company_id, customerId: order.customer_id,
      orderId: order.id, status: order.status, submittedAt: order.submitted_at })),
    leads: links.map((lead) => ({ companyId: lead.company_id, leadId: lead.id, address: lead.address ?? null,
      administrativeArea: lead.administrative_area ?? null, administrativeSubarea: lead.administrative_subarea ?? null })),
  });
}
