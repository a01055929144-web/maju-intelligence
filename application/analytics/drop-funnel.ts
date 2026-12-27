import { supabaseRequest } from "@/lib/store";
import { isSharePreviewBot } from "@/lib/pricing/short-share-feature";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export type DropStage = "view" | "inquiry" | "signup" | "first_order";

/** An explicit company allowlist is the only switch. There is no global enable path. */
export function dropFunnelEnabled(companyId: string) {
  return UUID.test(companyId) && (process.env.FEATURE_DROP_FUNNEL_COMPANY_IDS || "")
    .split(",").some((id) => id.trim() === companyId);
}

export function dropSourceCode(value: unknown) {
  return typeof value === "string" && UUID.test(value) ? value.toLowerCase() : null;
}

/** The opaque QR code is an existing sales stop ID; never trust it without the company/status filter. */
export async function resolveDropSource(companyId: string, value: unknown) {
  const sourceCode = dropSourceCode(value);
  if (!dropFunnelEnabled(companyId) || !sourceCode) return null;
  const rows = await supabaseRequest<Array<{ id: string }>>(
    `delivery_route_stops?select=id&id=eq.${sourceCode}&company_id=eq.${encodeURIComponent(companyId)}&stop_type=eq.sales&status=eq.completed&limit=1`,
  );
  return rows[0]?.id ?? null;
}

/** Idempotent by company, stop, stage and subject. Callers own inquiry/signup/order identity. */
export async function recordDropEvent(companyId: string, sourceCode: unknown, stage: DropStage, subjectId: unknown) {
  const stopId = await resolveDropSource(companyId, sourceCode);
  const subject = stage === "view" ? "qr" : dropSourceCode(subjectId);
  if (!stopId || !subject) return false;
  await supabaseRequest("sales_drop_funnel_events?on_conflict=company_id,source_stop_id,stage,subject_key", {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify({ company_id: companyId, source_stop_id: stopId, stage, subject_key: subject }),
  });
  return true;
}

/** Preserve the existing document fragment while carrying only a validated source query. */
export async function salesDropRedirectTarget(companyId: string, request: Request, target: string) {
  const destination = new URL(target, request.url);
  if (isSharePreviewBot(request.headers.get("user-agent") || "")) return destination;
  const sourceCode = new URL(request.url).searchParams.get("sourceCode");
  const validSource = await resolveDropSource(companyId, sourceCode).catch(() => null);
  if (validSource) {
    destination.searchParams.set("sourceCode", validSource);
    await recordDropEvent(companyId, validSource, "view", null).catch(() => undefined);
  }
  return destination;
}

export type DropFunnelCounts = { dropped: number; viewed: number; inquiries: number; signups: number; firstOrders: number };
type DropStop = { id: string; company_id: string; status: string; stop_type: string; route_date: string; driver_member_id: string; lead_id: string };
type DropEvent = { company_id: string; source_stop_id: string; stage: DropStage };

async function allRows<T>(path: string) {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await supabaseRequest<T[]>(`${path}&offset=${offset}&limit=1000`);
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

/** Server-only: staff/day are on the stop, region is resolved from its lead by the caller. */
export async function readDropFunnel(companyId: string) {
  if (!dropFunnelEnabled(companyId)) return null;
  const company = encodeURIComponent(companyId);
  const [stops, events] = await Promise.all([
    allRows<DropStop>(`delivery_route_stops?select=id,company_id,status,stop_type,route_date,driver_member_id,lead_id&company_id=eq.${company}&stop_type=eq.sales&status=eq.completed&order=id.asc`),
    allRows<DropEvent>(`sales_drop_funnel_events?select=company_id,source_stop_id,stage&company_id=eq.${company}&order=source_stop_id.asc,stage.asc,subject_key.asc`),
  ]);
  return { counts: countDropFunnel(companyId, stops, events), stops, events };
}

/** Each stage counts distinct completed sales stops, not page refreshes or repeat orders. */
export function countDropFunnel(companyId: string, stops: Array<{ id: string; company_id: string; status: string; stop_type: string }>, events: DropEvent[]): DropFunnelCounts {
  const dropped = new Set(stops.filter((stop) => stop.company_id === companyId && stop.stop_type === "sales" && stop.status === "completed").map((stop) => stop.id));
  const stages = { view: new Set<string>(), inquiry: new Set<string>(), signup: new Set<string>(), first_order: new Set<string>() };
  for (const event of events) if (event.company_id === companyId && dropped.has(event.source_stop_id) && stages[event.stage]) stages[event.stage].add(event.source_stop_id);
  return { dropped: dropped.size, viewed: stages.view.size, inquiries: stages.inquiry.size, signups: stages.signup.size, firstOrders: stages.first_order.size };
}
