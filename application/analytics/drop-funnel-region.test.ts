import { describe, expect, it } from "vitest";
import { buildRegionalLeadDropFunnel, type LeadLocation, type RegionalSalesDrop } from "./drop-funnel-region";
import type { CustomerOrder, LeadReaction } from "./drop-funnel";

const company = "company-a";
const other = "company-b";
const period = { from: "2026-12-01", to: "2026-12-31" };
const drop = (overrides: Partial<RegionalSalesDrop> = {}): RegionalSalesDrop => ({
  companyId: company, stopId: "stop-1", leadId: "lead-1", staffId: "staff-1", driverNameSnapshot: "합성 직원",
  routeDate: "2026-12-02", completedAt: "2026-12-02T01:00:00Z", stopType: "sales", status: "completed", ...overrides,
});
const reaction = (kind: LeadReaction["kind"], overrides: Partial<LeadReaction> = {}): LeadReaction => ({
  companyId: company, leadId: "lead-1", kind, occurredAt: "2026-12-03T01:00:00Z", ...overrides,
});
const order = (overrides: Partial<CustomerOrder> = {}): CustomerOrder => ({
  companyId: company, customerId: "customer-1", orderId: "order-1", status: "submitted",
  submittedAt: "2026-12-04T01:00:00Z", ...overrides,
});
const location = (overrides: Partial<LeadLocation> = {}): LeadLocation => ({
  companyId: company, leadId: "lead-1", address: "서울특별시 마포구 서교동 합성로 1",
  administrativeArea: "서울특별시 마포구", administrativeSubarea: null, ...overrides,
});

describe("lead funnel by district and neighborhood", () => {
  it("keeps the existing funnel counts and staff snapshot within one region", () => {
    const result = buildRegionalLeadDropFunnel(company, period, {
      drops: [drop(), drop()],
      reactions: [reaction("qr_inquiry"), reaction("store_signup")],
      links: [{ companyId: company, leadId: "lead-1", customerId: "customer-1" }],
      orders: [order()], leads: [location(), location()],
    });
    expect(result.totals.totals).toEqual({ dropped: 1, inquiries: 1, signups: 1, firstOrders: 1 });
    expect(result.regions).toHaveLength(1);
    expect(result.regions[0]).toMatchObject({ district: "서울특별시 마포구", neighborhood: "서교동",
      funnel: { totals: result.totals.totals, directSignups: 0 },
      byStaffDate: [{ staffId: "staff-1", driverNameSnapshot: "합성 직원", dropped: 1 }] });
  });

  it("separates direct signup and missing address without losing either company total", () => {
    const result = buildRegionalLeadDropFunnel(company, period, {
      drops: [drop()], reactions: [reaction("store_signup", { leadId: "lead-2", occurredAt: "2026-12-01T15:10:00Z" })],
      links: [], orders: [], leads: [location(), location({ leadId: "lead-2", address: null, administrativeArea: null })],
    });
    expect(result.totals.totals.dropped).toBe(1);
    expect(result.totals.directSignups).toBe(1);
    expect(result.regions.map((item) => [item.district, item.neighborhood, item.funnel.directSignups])).toEqual([
      [null, null, 1], ["서울특별시 마포구", "서교동", 0],
    ]);
  });

  it("does not count another company's data or double credit a shared customer's order across regions", () => {
    const result = buildRegionalLeadDropFunnel(company, period, {
      drops: [drop(), drop({ stopId: "stop-2", leadId: "lead-2", driverNameSnapshot: "다른 합성 직원" }),
        drop({ stopId: "foreign", leadId: "foreign", companyId: other })],
      reactions: [reaction("store_signup"), reaction("store_signup", { leadId: "lead-2" }),
        reaction("store_signup", { leadId: "foreign", companyId: other })],
      links: [{ companyId: company, leadId: "lead-1", customerId: "customer-1" },
        { companyId: company, leadId: "lead-2", customerId: "customer-1" }],
      orders: [order()], leads: [location(), location({ leadId: "lead-2", address: "서울특별시 강남구 역삼동 합성로 2", administrativeArea: "서울특별시 강남구" }),
        location({ leadId: "foreign", companyId: other })],
    });
    expect(result.totals.totals).toEqual({ dropped: 2, inquiries: 0, signups: 2, firstOrders: 0 });
    expect(result.regions).toHaveLength(2);
    expect(result.regions.every((item) => item.funnel.totals.firstOrders === 0)).toBe(true);
  });

  it("leaves road addresses without a neighborhood unassigned", () => {
    const result = buildRegionalLeadDropFunnel(company, period, {
      drops: [drop()], reactions: [], links: [], orders: [],
      leads: [location({ address: "서울특별시 마포구 합성로 1 상가동" })],
    });
    expect(result.regions[0]).toMatchObject({ district: "서울특별시 마포구", neighborhood: null });
  });
});
