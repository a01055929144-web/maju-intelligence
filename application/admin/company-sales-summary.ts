import { LEAD_CONTACT_ACTION_TYPES } from "@/domains/lead/contact-channels";
import { kstDateKey } from "@/domains/shared/kst-date";
import { storeInquiryEnabled } from "@/lib/store-inquiry-feature";
import { allRows } from "@/lib/all-rows";
import { getAdminSession } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { isAdminMapOverviewEnabled } from "@/lib/feature-modules";
import { isProductionStoreConfigured, supabaseRequest } from "@/lib/store/00-core";

export type CompanySalesRow = {
  companyId: string;
  companyName: string;
  leadCount: number;
  contactCount: number;
  newStoreCount: number;
  firstOrderCount: number | null;
  lastUsedOn: string | null;
  activeStoreCount: number;
  orderCount: number | "off" | "error";
  inquiryRate: string;
  consultationRate: string;
};

type Counts = [{ count: number }];
type Company = {
  id: string;
  name: string;
  leads: Counts;
  contacts: Counts;
  stores: Counts;
  activeStores: Counts;
  members: { app_users: { last_login_at: string } }[];
};

function read<T>(path: string) {
  return allRows<T>(url => supabaseRequest<T[]>(url), path);
}

const valid = "in.(submitted,received,in_delivery,delivered)";

// 이번 주 유효 주문이 있고 직전까지 유효 주문이 없는 거래처 수.
async function firstOrders(ids: string[], start: string, end: string) {
  const counts = new Map<string, number>();
  for (let i = 0; i < ids.length; i += 100) {
    const scope = ids.slice(i, i + 100).map(encodeURIComponent).join(",");
    const customers = await read<{ company_id: string }>(
      "normalized_customers?select=company_id,recent:store_orders!store_orders_customer_fk(),prior:store_orders!store_orders_customer_fk()" +
      `&company_id=in.(${scope})&recent=not.is.null&recent.status=${valid}&recent.submitted_at=gte.${start}&recent.submitted_at=lte.${end}` +
      `&prior=is.null&prior.status=${valid}&prior.submitted_at=lt.${start}&order=company_id,id`
    );
    for (const { company_id } of customers) counts.set(company_id, (counts.get(company_id) ?? 0) + 1);
  }
  return counts;
}

// 회사 목록과 상세는 같은 집계 기준을 쓴다. 선택 기능 하나의 장애가 다른 수치를 가리지 않는다.
type Metric = "orders" | "inquiries" | "consultations";
type MetricCounts = { total: number; handled: number };
async function comparison(ids: string[], metric: Metric, end: string) {
  const result = new Map<string, MetricCounts | "error">();
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    const scope = batch.map(encodeURIComponent).join(",");
    try {
      if (metric === "consultations") {
        // AD-2와 동일하게 양쪽 회사가 허용된 상담만 받는 회사에 귀속한다.
        const memberships = await read<{ company_id: string }>(
          `partner_memberships?select=company_id&company_id=in.(${scope})&order=company_id,id`,
        );
        const targets = new Set(memberships.map(row => row.company_id).filter(id => batch.includes(id)));
        targets.forEach(id => result.set(id, { total: 0, handled: 0 }));
        if (!targets.size) continue;
        const recipients = Array.from(targets).map(encodeURIComponent).join(",");
        const rows = await read<{ target_company_id: string; source_company_id: string; status: string }>(
          `partner_referrals?select=target_company_id,source_company_id,status&target_company_id=in.(${recipients})&consent_at=lte.${end}&order=target_company_id,id`,
        );
        for (const row of rows) {
          if (!targets.has(row.target_company_id) || !isFeatureEnabled("PARTNER_NETWORK", row.source_company_id)) continue;
          const id = row.target_company_id;
          const counts = result.get(id);
          if (!counts || counts === "error") continue;
          counts.total++;
          if (["contacted", "quoted", "first_trade", "closed", "rejected"].includes(row.status)) counts.handled++;

        }
        continue;
      }
      const query = metric === "orders"
        ? `total:store_orders(count)&total.status=${valid}&total.submitted_at=lte.${end}`
        : `total:store_inquiries(count),handled:store_inquiries(count)&total.created_at=lte.${end}&handled.created_at=lte.${end}&handled.status=in.(contacted,closed)`;
      const rows = await read<{ id: string; total: Counts; handled: Counts }>(
        `companies?select=id,${query}&id=in.(${scope})&company_kind=neq.internal&order=id`,
      );
      for (const row of rows) result.set(row.id, { total: row.total[0].count, handled: metric === "orders" ? 0 : row.handled[0].count });
      for (const id of batch) if (!result.has(id)) result.set(id, "error");
    } catch (error) {
      if (metric === "consultations" && error instanceof Error && /PGRST205|42P01/.test(error.message)) {
        for (const id of batch) result.delete(id);
        continue;
      }
      for (const id of batch) result.set(id, "error");
    }
  }
  return result;
}

function rate(counts: MetricCounts | "error" | undefined) {
  if (!counts) return "꺼짐";
  if (counts === "error") return "조회 실패";
  if (!counts.total) return "대상 없음";
  return `${Math.round(counts.handled * 1000 / counts.total) / 10}% (${counts.handled}/${counts.total})`;
}

export async function getCompanySalesSummary(companyId?: string, now = new Date()) {
  const session = await getAdminSession();
  if (!session) return null;
  const asOf = now.toISOString();
  const rows: CompanySalesRow[] = [];
  if (!isAdminMapOverviewEnabled()) return { status: "off", asOf, rows } as const;
  if (!isProductionStoreConfigured()) return { status: "error", asOf, rows } as const;

  // 한국 날짜의 요일을 구한 뒤 월요일 한국 자정을 UTC로 변환한다.
  const monday = new Date(kstDateKey(now));
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const start = encodeURIComponent(new Date(kstDateKey(monday) + "T00:00:00+09:00").toISOString());
  const end = encodeURIComponent(asOf);
  try {
    const companies = await read<Company>(
      "companies?select=id,name,leads:business_permit_leads(count),contacts:lead_actions(count),stores:store_accounts(count),activeStores:store_accounts(count),members:company_members(app_users!inner(last_login_at))" +
      "&company_kind=neq.internal" + (companyId === undefined ? "" : `&id=eq.${encodeURIComponent(companyId)}`) +
      "&leads.merged_into_lead_id=is.null&leads.created_at=lte." + end +
      `&contacts.action_type=in.(${LEAD_CONTACT_ACTION_TYPES.join(",")})&contacts.voided_at=is.null&contacts.created_at=gte.${start}&contacts.created_at=lte.${end}` +
      `&stores.status=eq.active&stores.created_at=gte.${start}&stores.created_at=lte.${end}` +
      `&activeStores.status=eq.active&activeStores.created_at=lte.${end}` +
      `&members.status=eq.active&members.app_users.last_login_at=lte.${end}&members.order=app_users(last_login_at).desc.nullslast&members.limit=1&order=name,id`
    );
    const ordering = new Set(companies.filter(c => isFeatureEnabled("STORE_ORDERING", c.id)).map(c => c.id));
    const ids = companies.map(c => c.id);
    const admin = session.role === "super_admin" && Boolean(session.userId);
    const partners = admin ? ids.filter(id => isFeatureEnabled("PARTNER_NETWORK", id)) : [];
    const [orders, totals, inquiries, consultations] = await Promise.all([
      firstOrders(Array.from(ordering), start, end),
      comparison(Array.from(ordering), "orders", end),
      comparison(admin ? ids.filter(storeInquiryEnabled) : [], "inquiries", end),
      comparison(partners, "consultations", end),
    ]);
    const result = companies.map<CompanySalesRow>(c => {
      const count = totals.get(c.id);
      const login = c.members[0]?.app_users.last_login_at;
      return {
        companyId: c.id, companyName: c.name, leadCount: c.leads[0].count, contactCount: c.contacts[0].count,
        newStoreCount: c.stores[0].count, firstOrderCount: ordering.has(c.id) ? orders.get(c.id) ?? 0 : null,
        activeStoreCount: c.activeStores[0].count,
        orderCount: count === "error" ? "error" : count?.total ?? "off",
        inquiryRate: admin ? rate(inquiries.get(c.id)) : "권한 없음",
        consultationRate: !admin ? "권한 없음" : rate(consultations.get(c.id)),
        lastUsedOn: login ? kstDateKey(login) : null,
      };
    });
    return { status: "ok", asOf, rows: result } as const;
  } catch {
    return { status: "error", asOf, rows } as const;
  }
}

export async function getCompanyTrends(companyId?: string, now = new Date()) {
  const summary = await getCompanySalesSummary(companyId, now);
  if (!summary || summary.status !== "ok") return summary;
  const month = new Date(kstDateKey(now) + "T00:00:00Z");
  month.setUTCDate(1);
  const boundary = () => encodeURIComponent(kstDateKey(month).slice(0, 7) + "-01T00:00:00+09:00");
  const current = boundary();
  month.setUTCMonth(month.getUTCMonth() - 1);
  const prior = boundary();
  const end = encodeURIComponent(now.toISOString());
  const idle = encodeURIComponent(new Date(now.getTime() - 14 * 86400000).toISOString());
  const rows = await Promise.all(summary.rows.map(async row => {
    const enabled = typeof row.orderCount === "number";
    const orders = enabled ? ",cur:store_orders(count),prev:store_orders(count)" +
      `&cur.status=${valid}&cur.submitted_at=gte.${current}&cur.submitted_at=lte.${end}` +
      `&prev.status=${valid}&prev.submitted_at=gte.${prior}&prev.submitted_at=lt.${current}` : "";
    try {
      const [data] = await read<{ id: string; added: Counts; recent: unknown[]; cur: Counts; prev: Counts }>(
        "companies?select=id,added:store_accounts(count),recent:company_members(app_users!inner())" +
        orders + `&company_kind=neq.internal&id=eq.${encodeURIComponent(row.companyId)}` +
        `&added.status=eq.active&added.created_at=gte.${current}&added.created_at=lte.${end}` +
        `&recent.status=eq.active&recent.app_users.last_login_at=gt.${idle}&recent.app_users.last_login_at=lte.${end}&recent.limit=1`
      );
      if (data.id !== row.companyId) throw new Error("scope");
      return { companyId: row.companyId, added: data.added[0].count, dormant: data.recent.length === 0,
        monthlyOrders: enabled ? [data.prev[0].count, data.cur[0].count] : row.orderCount };
    } catch {
      return { companyId: row.companyId, error: true };
    }
  }));
  return { status: "ok", asOf: summary.asOf, rows } as const;
}
