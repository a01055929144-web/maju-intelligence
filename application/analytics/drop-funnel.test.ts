import { describe, expect, it } from "vitest";
import { buildLeadDropFunnel, type CustomerOrder, type LeadReaction, type SalesDrop } from "./drop-funnel";

const company = "company-a";
const other = "company-b";
const period = { from: "2026-12-01", to: "2026-12-31" };
const drop = (overrides: Partial<SalesDrop> = {}): SalesDrop => ({
  companyId: company, stopId: "stop-1", leadId: "lead-1", staffId: "staff-1", routeDate: "2026-12-02",
  completedAt: "2026-12-02T01:00:00Z", stopType: "sales", status: "completed", ...overrides,
});
const reaction = (kind: LeadReaction["kind"], overrides: Partial<LeadReaction> = {}): LeadReaction => ({
  companyId: company, leadId: "lead-1", kind, occurredAt: "2026-12-03T01:00:00Z", ...overrides,
});
const order = (overrides: Partial<CustomerOrder> = {}): CustomerOrder => ({
  companyId: company, customerId: "customer-1", orderId: "order-1", status: "submitted",
  submittedAt: "2026-12-04T01:00:00Z", ...overrides,
});
const link = { companyId: company, leadId: "lead-1", customerId: "customer-1" };

describe("lead-based company QR funnel", () => {
  it("counts linked inquiry, signup and first valid order once", () => {
    const result = buildLeadDropFunnel(company, period, {
      drops: [drop(), drop()], reactions: [reaction("qr_inquiry"), reaction("qr_inquiry"), reaction("store_signup", { occurredAt: "2026-12-03T02:00:00Z" })],
      links: [link], orders: [order(), order({ orderId: "order-2", submittedAt: "2026-12-05T01:00:00Z" })],
    });
    expect(result.totals).toEqual({ dropped: 1, inquiries: 1, signups: 1, firstOrders: 1 });
    expect(result.byStaffDate).toEqual([{ staffId: "staff-1", routeDate: "2026-12-02", dropped: 1, inquiries: 1, signups: 1, firstOrders: 1 }]);
    expect(result.directSignups).toBe(0);
  });

  it("attributes reactions to the most recent prior drop without duplicating the company total", () => {
    const result = buildLeadDropFunnel(company, period, {
      drops: [drop(), drop({ stopId: "stop-2", staffId: "staff-2", routeDate: "2026-12-04", completedAt: "2026-12-04T01:00:00Z" })],
      reactions: [reaction("qr_inquiry"), reaction("store_signup", { occurredAt: "2026-12-05T01:00:00Z" })],
      links: [link], orders: [order({ submittedAt: "2026-12-06T01:00:00Z" })],
    });
    expect(result.totals).toEqual({ dropped: 1, inquiries: 1, signups: 1, firstOrders: 1 });
    expect(result.byStaffDate).toEqual([
      { staffId: "staff-1", routeDate: "2026-12-02", dropped: 1, inquiries: 1, signups: 0, firstOrders: 0 },
      { staffId: "staff-2", routeDate: "2026-12-04", dropped: 1, inquiries: 0, signups: 1, firstOrders: 1 },
    ]);
  });

  it("keeps signup without an earlier drop in direct signup, including a Korean midnight boundary", () => {
    const result = buildLeadDropFunnel(company, period, {
      drops: [drop({ completedAt: "2026-12-02T02:00:00Z" })],
      reactions: [reaction("store_signup", { occurredAt: "2026-12-01T15:10:00Z" })],
      links: [link], orders: [order()],
    });
    expect(result).toMatchObject({ totals: { dropped: 1, inquiries: 0, signups: 0, firstOrders: 0 }, directSignups: 1 });
  });

  it("does not call signup direct when the lead was visited before the selected period", () => {
    const result = buildLeadDropFunnel(company, period, {
      drops: [drop({ routeDate: "2026-11-30", completedAt: "2026-11-30T01:00:00Z" })],
      reactions: [reaction("store_signup")], links: [link], orders: [order()],
    });
    expect(result).toMatchObject({ totals: { dropped: 0, inquiries: 0, signups: 0, firstOrders: 0 }, directSignups: 0 });
  });

  it("rejects other companies, unfinished stops and events before the drop", () => {
    const result = buildLeadDropFunnel(company, period, {
      drops: [drop({ companyId: other, stopId: "foreign" }), drop({ status: "planned", stopId: "planned" }), drop()],
      reactions: [reaction("qr_inquiry", { companyId: other }), reaction("qr_inquiry", { occurredAt: "2026-12-01T01:00:00Z" }), reaction("store_signup")],
      links: [{ ...link, companyId: other }], orders: [order()],
    });
    expect(result.totals).toEqual({ dropped: 1, inquiries: 0, signups: 1, firstOrders: 0 });
  });

  it("ignores cancelled orders and orders before signup when finding the first valid order", () => {
    const result = buildLeadDropFunnel(company, period, {
      drops: [drop()], reactions: [reaction("store_signup")], links: [link],
      orders: [order({ orderId: "cancelled", status: "cancelled", submittedAt: "2026-12-02T02:00:00Z" }),
        order({ orderId: "too-early", submittedAt: "2026-12-02T03:00:00Z" }), order()],
    });
    expect(result.totals.firstOrders).toBe(0);
  });

  it("uses the first non-cancelled order for a linked lead", () => {
    const result = buildLeadDropFunnel(company, period, {
      drops: [drop()], reactions: [reaction("store_signup")], links: [link],
      orders: [order({ status: "cancelled", submittedAt: "2026-12-03T02:00:00Z" }),
        order({ orderId: "foreign", companyId: other, submittedAt: "2026-12-03T03:00:00Z" }),
        order({ orderId: "valid", submittedAt: "2026-12-04T01:00:00Z" })],
    });
    expect(result.totals.firstOrders).toBe(1);
  });

  it("does not attribute one customer's first order to two matched leads", () => {
    const result = buildLeadDropFunnel(company, period, {
      drops: [drop(), drop({ stopId: "stop-2", leadId: "lead-2" })],
      reactions: [reaction("store_signup"), reaction("store_signup", { leadId: "lead-2" })],
      links: [link, { ...link, leadId: "lead-2" }], orders: [order()],
    });
    expect(result.totals).toEqual({ dropped: 2, inquiries: 0, signups: 2, firstOrders: 0 });
  });

  it("selects the drop cohort by route date, not by later reaction date", () => {
    const result = buildLeadDropFunnel(company, { from: "2026-12-02", to: "2026-12-02" }, {
      drops: [drop(), drop({ stopId: "outside", leadId: "lead-2", routeDate: "2026-12-03" })],
      reactions: [reaction("store_signup", { occurredAt: "2027-01-01T01:00:00Z" })], links: [link], orders: [],
    });
    expect(result.totals).toEqual({ dropped: 1, inquiries: 0, signups: 1, firstOrders: 0 });
  });

  it("rejects invalid periods", () => {
    expect(() => buildLeadDropFunnel(company, { from: "2026-12-31", to: "2026-12-01" }, { drops: [], reactions: [], links: [], orders: [] })).toThrow();
  });
});
