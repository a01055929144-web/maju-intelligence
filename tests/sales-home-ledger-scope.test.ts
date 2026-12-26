import { describe, expect, it } from "vitest";
import { buildSalesHomeSummary } from "../application/analytics/sales-home-summary";
import { mergeSalesHomeLedgerRows, salesHomeLedgerCutoff, salesHomeLedgerFilters } from "../application/analytics/sales-home-ledger-scope";
import type { PermitLeadItem, SalesContactLedgerItem } from "../lib/store";

const now = new Date("2026-12-21T00:30:00+09:00");
const row = (id: string, createdAt: string, extra: Partial<SalesContactLedgerItem> = {}): SalesContactLedgerItem => ({
  actionType: "call", businessName: "합성 매장", collateralTypes: [], createdAt, id,
  leadId: extra.leadId || "lead", leadStatus: "재연락 예정", ...extra
});

describe("sales home ledger scope", () => {
  it("keeps the inclusive 90 KST calendar days and every explicit or legacy follow-up", () => {
    expect(salesHomeLedgerCutoff(now)).toBe("2026-09-22T15:00:00.000Z");
    const boundary = row("boundary", "2026-09-22T15:00:00.000Z");
    const tooOld = row("old", "2026-09-22T14:59:59.999Z");
    const explicit = row("explicit", "2025-01-01T00:00:00.000Z", { followUpAt: "2026-12-20T09:00:00+09:00" });
    const legacy = row("legacy", "2025-01-01T00:00:00.000Z", { memo: "통화 후 [리마인드: 2026-12-22]" });

    expect(mergeSalesHomeLedgerRows([boundary, tooOld], [explicit, legacy, boundary], now)).toEqual([
      boundary,
      { ...explicit },
      { ...legacy, followUpAt: "2026-12-22T09:00:00+09:00" }
    ]);
  });

  it("deduplicates query overlap without changing monthly or due follow-up numbers", () => {
    const recent = row("recent", "2026-12-20T01:00:00.000Z", { actionType: "sms" });
    const overdue = row("overdue", "2025-01-01T00:00:00.000Z", { followUpAt: "2026-12-19T09:00:00+09:00" });
    const completed = row("completed", "2025-01-02T00:00:00.000Z", { followUpAt: "2026-12-18T09:00:00+09:00", result: "완료" });
    const irrelevant = row("irrelevant", "2025-01-03T00:00:00.000Z");
    const original = [recent, overdue, completed, irrelevant];
    const scoped = mergeSalesHomeLedgerRows([recent], [overdue, completed, recent], now) as SalesContactLedgerItem[];
    const lead = {
      businessName: "합성 매장", createdAt: "2025-01-01T00:00:00Z", grade: null, id: "lead", industryPrimary: "한식",
      industryTags: [], isActive: true, isDuplicate: false, isTargetIndustry: true, isTemporaryOperation: false,
      isTemporaryOperationSuspected: false, leadPeriod: "past", nextActionReasons: [], scoreBreakdown: {}, scoreTotal: 70,
      status: "재연락 예정", updatedAt: "2026-12-01T00:00:00Z"
    } satisfies PermitLeadItem;
    const summary = (ledger: SalesContactLedgerItem[]) => buildSalesHomeSummary([lead], ledger, now);
    const due = (ledger: SalesContactLedgerItem[]) => new Set(ledger.filter(item => item.followUpAt?.slice(0, 10) <= "2026-12-21").map(item => item.leadId)).size;

    expect(scoped.map(item => item.id)).toEqual(["recent", "completed", "overdue"]);
    expect(summary(scoped).channelCounts).toEqual(summary(original).channelCounts);
    expect(summary(scoped).totals.contactedThisMonth).toBe(summary(original).totals.contactedThisMonth);
    expect(summary(scoped).tasks.followUpToday).toBe(summary(original).tasks.followUpToday);
    expect(due(scoped)).toBe(due(original));
  });

  it("builds independent recent, explicit, and legacy reminder filters", () => {
    const [recent, scheduled, legacy] = salesHomeLedgerFilters(now).map((filter) => new URLSearchParams(filter.slice(1)));
    expect(recent.get("created_at")).toBe(`gte.${salesHomeLedgerCutoff(now)}`);
    expect(scheduled.get("follow_up_at")).toBe("not.is.null");
    expect(legacy.get("memo")).toBe("like.*[리마인드:*");
  });
});
