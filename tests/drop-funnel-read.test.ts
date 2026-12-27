import { afterEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => vi.fn());
vi.mock("@/lib/store", () => ({ supabaseRequest: db }));
import { dropFunnelEnabled, readLeadDropFunnel, readRegionalLeadDropFunnel } from "../application/analytics/drop-funnel-read";

const company = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";

afterEach(() => { delete process.env.FEATURE_DROP_FUNNEL_COMPANY_IDS; db.mockReset(); });

describe("company scoped drop funnel reads", () => {
  it("requires an exact company allowlist entry", () => {
    expect(dropFunnelEnabled(company)).toBe(false);
    process.env.FEATURE_DROP_FUNNEL_COMPANY_IDS = other;
    expect(dropFunnelEnabled(company)).toBe(false);
    process.env.FEATURE_DROP_FUNNEL_COMPANY_IDS = company;
    expect(dropFunnelEnabled(company)).toBe(true);
    expect(dropFunnelEnabled("")).toBe(false);
  });

  it("scopes every source query to the authenticated company and maps existing records", async () => {
    db.mockImplementation(async (path: string) => {
      if (path.startsWith("delivery_route_stops?")) return [{ company_id: company, id: "stop-1", lead_id: "lead-1", driver_member_id: "staff-1", route_date: "2026-12-02", completed_at: "2026-12-02T01:00:00Z", stop_type: "sales", status: "completed" }];
      if (path.startsWith("lead_actions?")) return [
        { company_id: company, lead_id: "lead-1", action_type: "qr_inquiry", created_at: "2026-12-03T01:00:00Z" },
        { company_id: company, lead_id: "lead-1", action_type: "store_signup", created_at: "2026-12-03T02:00:00Z" },
      ];
      if (path.startsWith("business_permit_leads?")) return [{ company_id: company, id: "lead-1", matched_customer_id: "customer-1" }];
      if (path.startsWith("store_orders?")) return [{ company_id: company, id: "order-1", customer_id: "customer-1", status: "submitted", submitted_at: "2026-12-04T01:00:00Z" }];
      throw new Error("unexpected path");
    });
    const result = await readLeadDropFunnel(company, { from: "2026-12-01", to: "2026-12-31" });
    expect(result.totals).toEqual({ dropped: 1, inquiries: 1, signups: 1, firstOrders: 1 });
    expect(db).toHaveBeenCalledTimes(4);
    for (const [path, init] of db.mock.calls) {
      expect(path).toContain(`company_id=eq.${company}`);
      expect(init?.method).toBeUndefined();
    }
    expect(db.mock.calls[0][0]).toContain("route_date=lte.2026-12-31");
    expect(db.mock.calls[1][0]).toContain("action_type=in.(qr_inquiry,store_signup)");
  });

  it("reads company-scoped region metadata and staff snapshot without changing the default reader", async () => {
    db.mockImplementation(async (path: string) => {
      if (path.startsWith("delivery_route_stops?")) return [{ company_id: company, id: "stop-1", lead_id: "lead-1", driver_member_id: "staff-1",
        driver_name_snapshot: "합성 직원", route_date: "2026-12-02", completed_at: "2026-12-02T01:00:00Z", stop_type: "sales", status: "completed" }];
      if (path.startsWith("lead_actions?")) return [{ company_id: company, lead_id: "lead-1", action_type: "qr_inquiry", created_at: "2026-12-03T01:00:00Z" }];
      if (path.startsWith("business_permit_leads?")) return [{ company_id: company, id: "lead-1", matched_customer_id: null,
        address: "서울특별시 마포구 서교동 합성로 1", administrative_area: "서울특별시 마포구", administrative_subarea: null }];
      throw new Error("unexpected path");
    });
    const result = await readRegionalLeadDropFunnel(company, { from: "2026-12-01", to: "2026-12-31" });
    expect(result.regions[0]).toMatchObject({ district: "서울특별시 마포구", neighborhood: "서교동",
      byStaffDate: [{ driverNameSnapshot: "합성 직원", dropped: 1, inquiries: 1 }] });
    expect(db).toHaveBeenCalledTimes(3);
    for (const [path, init] of db.mock.calls) {
      expect(path).toContain(`company_id=eq.${company}`);
      expect(path).not.toMatch(/phone|representative_name/);
      expect(init?.method).toBeUndefined();
    }
    expect(db.mock.calls[0][0]).toContain("driver_name_snapshot");
    expect(db.mock.calls[2][0]).toContain("administrative_subarea");
    expect(db.mock.calls[2][0]).not.toContain("matched_customer_id=not.is.null");
  });
});
