import "server-only";
import { supabaseRequest } from "./store";
import { requireAdminSession } from "./auth";
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
type Target = { name: string; districts: string[]; all_dongs: boolean; dong_pairs: string[]; company_ids: string[] };
type Details = { region_group_id: string; title: string; partner_label: string; starts_at: string; ends_at: string; unit_fee_krw: number };
export type Region = Target & { id: string };
export type Offer = Details & { id: string; enabled: boolean; approved_at: string | null };
export type AdCommand = { action: "create"; group: Target } | { action: "edit"; group: Target; id: string }
  | { action: "register"; benefit: Details } | { action: "delete" | "approve" | "disable"; id: string };
const label = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= 80;
const date = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v));
function valid(c: AdCommand) {
  if (!c || typeof c !== "object") return false;
  if (c.action !== "register" && c.action !== "create" && (typeof c.id !== "string" || !uuid.test(c.id))) return false;
  if (c.action === "register") {
    const b = c.benefit;
    return b && uuid.test(b.region_group_id) && label(b.title) && label(b.partner_label) && date(b.starts_at) && date(b.ends_at)
      && Date.parse(b.starts_at) < Date.parse(b.ends_at) && Number.isInteger(b.unit_fee_krw) && b.unit_fee_krw >= 0 && b.unit_fee_krw <= 2147483647;
  }
  if (c.action !== "create" && c.action !== "edit") return ["delete", "approve", "disable"].includes(c.action);
  const g = c.group;
  return g && label(g.name) && Array.isArray(g.districts) && g.districts.length > 0 && g.districts.every(label)
    && Array.isArray(g.company_ids) && g.company_ids.every(v => typeof v === "string" && uuid.test(v))
    && Array.isArray(g.dong_pairs) && (g.all_dongs === true ? !g.dong_pairs.length :
      g.all_dongs === false && g.dong_pairs.length > 0 && g.dong_pairs.every(pair => {
        if (!label(pair)) return false;
        const [district, dong, extra] = pair.split("/");
        return extra === undefined && g.districts.includes(district) && Boolean(dong?.trim());
      }));
}
type EventRow = { benefit_id: string; company_id: string; store_profile_id: string; kind: "impression" | "click" | "consultation"; occurred_at: string };

export async function adsAdmin() {
  const actor = await requireAdminSession();
  return actor?.role === "super_admin" && actor.userId && uuid.test(actor.userId) ? actor.userId : null;
}

function targetFields({ name, districts, all_dongs, dong_pairs, company_ids }: Target) {
  return { name: name.trim(), districts, all_dongs, dong_pairs, company_ids };
}

export async function changeStoreAds(input: unknown) {
  const actor = await adsAdmin();
  if (!actor) return 403;
  const c = input as AdCommand;
  if (!valid(c)) return 400;
  const groups = "ad_region_groups";
  const offers = "ad_store_benefits";
  if (c.action === "create" || c.action === "register") {
    const group = c.action === "create";
    await supabaseRequest(group ? groups : offers, { method: "POST",
      body: JSON.stringify(c.action === "create" ? targetFields(c.group) : { region_group_id: c.benefit.region_group_id, title: c.benefit.title.trim(), partner_label: c.benefit.partner_label.trim(), starts_at: c.benefit.starts_at, ends_at: c.benefit.ends_at, unit_fee_krw: c.benefit.unit_fee_krw, enabled: false }) });
    return 201;
  }
  const filter = "?id=eq." + c.id;
  const affected = async (path: string, patch?: object) => {
    const rows = await supabaseRequest<{ id: string }[]>(path + "&select=id", {
      method: patch ? "PATCH" : "DELETE", body: patch ? JSON.stringify(patch) : undefined,
    });
    return rows.length === 1 ? 200 : 409;
  };
  if (c.action === "delete") return affected(groups + filter);
  if (c.action === "edit") {
    const used = await supabaseRequest<{ id: string }[]>(offers + "?select=id&region_group_id=eq." + c.id + "&limit=1");
    if (used.length) return 409;
    return affected(groups + filter, targetFields(c.group));
  }
  if (c.action === "disable") return affected(offers + filter + "&enabled=eq.true", { enabled: false });
  const now = encodeURIComponent(new Date().toISOString());
  return affected(offers + filter + "&approved_at=is.null&enabled=eq.false&ends_at=gt." + now,
    { approved_at: decodeURIComponent(now), approved_by: actor, enabled: true });
}

export async function storeAdsReport(from: string, to: string) {
  if (!(await adsAdmin())) return 403;
  if (!date(from) || !date(to) || !(Date.parse(to)>Date.parse(from)) ||
    Date.parse(to)-Date.parse(from)> 93*86400000) return 400;
  const groups = await supabaseRequest<Region[]>("ad_region_groups?select=id,name,districts,all_dongs,dong_pairs,company_ids&order=created_at.desc,id");
  const offers = await supabaseRequest<Offer[]>("ad_store_benefits?select=id,region_group_id,title,partner_label,unit_fee_krw,starts_at,ends_at,enabled,approved_at&order=created_at.desc,id");
  const counts = new Map(offers.map(o => [o.id, { impression: 0, click: 0, consultation: 0 }]));
  const requests: EventRow[] = [];
  let offset = 0;
  for (;;) {
    const events = await supabaseRequest<(EventRow & { event_key: string })[]>(
      "ad_store_events?select=benefit_id,company_id,store_profile_id,kind,occurred_at,event_key&occurred_at=gte." + encodeURIComponent(from) +
      "&occurred_at=lt." + encodeURIComponent(to) + "&order=occurred_at,benefit_id,company_id,store_profile_id,kind,event_key&limit=500&offset=" + offset);
    if (!events.length) break;
    for (const event of events) {
      const count = counts.get(event.benefit_id);
      if (!count) throw new Error("incomplete settlement");
      count[event.kind]++;
      if (event.kind === "consultation") requests.push(event);
    }
    offset += events.length;
  }
  return { groups, benefits: offers.map(o => {
    const metrics = counts.get(o.id)!;
    return { ...o, ...metrics, amount: metrics.consultation * o.unit_fee_krw };
  }), requests };
}
