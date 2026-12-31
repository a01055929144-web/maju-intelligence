import { LEAD_CONTACT_ACTION_TYPES } from "@/domains/lead/contact-channels";
import { kstDateKey } from "@/domains/shared/kst-date";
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
};

type Counts = [{ count: number }];
type Company = {
  id: string;
  name: string;
  leads: Counts;
  contacts: Counts;
  stores: Counts;
  members: { app_users: { last_login_at: string } }[];
};

function read<T>(path: string) {
  return allRows<T>(url => supabaseRequest<T[]>(url), path);
}

// 주문 수가 아니라 이번 주 유효 주문이 있고 그 전에 유효 주문이 없는 거래처 수.
async function firstOrders(ids: string[], start: string, end: string) {
  const counts = new Map<string, number>();
  const valid = "in.(submitted,received,in_delivery,delivered)";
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

export async function getCompanySalesSummary(companyId?: string, now = new Date()) {
  if (!await getAdminSession()) return null;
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
      "companies?select=id,name,leads:business_permit_leads(count),contacts:lead_actions(count),stores:store_accounts(count),members:company_members(app_users!inner(last_login_at))" +
      "&company_kind=neq.internal" + (companyId === undefined ? "" : `&id=eq.${encodeURIComponent(companyId)}`) +
      "&leads.merged_into_lead_id=is.null&leads.created_at=lte." + end +
      `&contacts.action_type=in.(${LEAD_CONTACT_ACTION_TYPES.join(",")})&contacts.voided_at=is.null&contacts.created_at=gte.${start}&contacts.created_at=lte.${end}` +
      `&stores.status=eq.active&stores.created_at=gte.${start}&stores.created_at=lte.${end}` +
      `&members.status=eq.active&members.app_users.last_login_at=lte.${end}&members.order=app_users(last_login_at).desc.nullslast&members.limit=1&order=name,id`
    );
    const ordering = new Set(companies.filter(c => isFeatureEnabled("STORE_ORDERING", c.id)).map(c => c.id));
    const orders = await firstOrders(Array.from(ordering), start, end);
    const result = companies.map(c => {
      const login = c.members[0]?.app_users.last_login_at;
      return {
        companyId: c.id, companyName: c.name, leadCount: c.leads[0].count, contactCount: c.contacts[0].count,
        newStoreCount: c.stores[0].count, firstOrderCount: ordering.has(c.id) ? orders.get(c.id) ?? 0 : null,
        lastUsedOn: login ? kstDateKey(login) : null,
      };
    });
    return { status: "ok", asOf, rows: result } as const;
  } catch {
    return { status: "error", asOf, rows } as const;
  }
}
