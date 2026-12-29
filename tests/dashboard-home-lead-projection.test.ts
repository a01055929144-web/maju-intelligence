import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSalesHomeSummary, type SalesHomeSummaryLead } from "../application/analytics/sales-home-summary";
import { listPermitLeads, listPermitLeadsForHomeSummary, type SalesContactLedgerItem } from "../lib/store";

const now = new Date("2026-10-25T12:30:00+09:00");
const rows = [
  { id: "new", business_name: "신규 매장", status: "신규 수집", score_total: 75, created_at: "2026-10-25T00:00:00Z", lead_period: "today", phone: null, matched_customer_id: null, is_active: true },
  { id: "hot", business_name: "관심 매장", status: "전화 대상", score_total: 95, created_at: "2026-10-10T00:00:00Z", lead_period: "older", phone: "010-1111-2222", matched_customer_id: null, is_active: true },
  { id: "recontact", business_name: "다시 연락 매장", status: "재연락 예정", score_total: 80, created_at: "2026-10-09T00:00:00Z", lead_period: "older", phone: null, matched_customer_id: null, is_active: true },
  { id: "break", business_name: "영업시간 매장", status: "신규 수집", score_total: 70, created_at: "2026-10-08T00:00:00Z", lead_period: "older", phone: null, matched_customer_id: null, is_active: true }
] as const;

const ledger = [{
  actionType: "call", address: "서울", businessName: "다시 연락 매장", collateralTypes: [], createdAt: "2026-10-20T01:00:00Z",
  followUpAt: "2026-10-25T00:00:00Z", id: "action", leadId: "recontact", leadStatus: "재연락 예정", phone: ""
}] satisfies SalesContactLedgerItem[];

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("dashboard home lead projection", () => {
  it("keeps the existing summary while selecting only its nine lead columns without an exact count", async () => {
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    const requests: URL[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      requests.push(url);
      if (url.pathname.endsWith("/business_permit_leads") && url.searchParams.get("select") === "id") {
        return Response.json([], { headers: { "content-range": "0-0/4" } });
      }
      if (url.pathname.endsWith("/business_permit_leads")) return Response.json(rows);
      if (url.pathname.endsWith("/lead_business_hour_intervals")) {
        return Response.json([{ lead_id: "break", weekday: 0, interval_index: 0, opens_at: "12:00:00", closes_at: "13:00:00", is_closed: true }]);
      }
      return Response.json([]);
    });

    const legacy = await listPermitLeads("company-1", { excludeExcluded: true, limit: 3000 });
    const legacyRequests = [...requests];
    requests.length = 0;
    const projected = await listPermitLeadsForHomeSummary("company-1");

    expect(buildSalesHomeSummary(projected, ledger, now)).toEqual(buildSalesHomeSummary(legacy.leads, ledger, now));
    expect(buildSalesHomeSummary(projected, ledger, now).tasks).toMatchObject({ breakTimeVisit: 1, followUpToday: 1, newToday: 1 });

    const leadRequest = requests.find((url) => url.pathname.endsWith("/business_permit_leads"));
    expect(leadRequest?.searchParams.get("select")).toBe("id,business_name,status,score_total,created_at,lead_period,phone,matched_customer_id,is_active");
    expect(leadRequest?.searchParams.get("company_id")).toBe("eq.company-1");
    expect(leadRequest?.searchParams.get("limit")).toBe("3000");
    expect(leadRequest?.searchParams.get("offset")).toBe("0");
    const legacyLeadRequest = legacyRequests.find((url) => url.pathname.endsWith("/business_permit_leads") && url.searchParams.get("select") === "*");
    expect(leadRequest?.searchParams.get("order")).toBe(legacyLeadRequest?.searchParams.get("order"));
    expect(leadRequest?.searchParams.getAll("status")).toEqual(legacyLeadRequest?.searchParams.getAll("status"));
    expect(requests.some((url) => url.searchParams.get("select") === "id" && url.searchParams.get("limit") === "1")).toBe(false);
    expect(projected satisfies SalesHomeSummaryLead[]).toHaveLength(4);
  });
});
