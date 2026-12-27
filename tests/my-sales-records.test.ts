import { describe, expect, it } from "vitest";
import { buildMySalesRecords } from "../domains/lead/my-sales-records";

const now = new Date("2026-12-26T10:00:00+09:00");
const row = (id: string, leadId: string, createdAt: string, extra: Record<string, string> = {}) => ({ actionType: "sms", actorName: "합성 담당", businessName: `매장 ${leadId}`, createdAt, id, leadId, ...extra });

describe("buildMySalesRecords", () => {
  it("keeps only my records of the last 7 days and counts today", () => {
    const result = buildMySalesRecords([
      row("1", "a", "2026-12-26T01:00:00Z"),
      row("2", "b", "2026-12-20T01:00:00Z"),
      row("3", "c", "2026-12-19T01:00:00Z"),
      row("4", "d", "2026-12-26T02:00:00Z", { actorName: "다른 직원" })
    ], "합성 담당", now);
    expect(result.recent.map((item) => item.id)).toEqual(["1", "2"]);
    expect(result.todayCount).toBe(1);
    expect(result.weekCount).toBe(2);
  });

  it("lists follow-ups by the latest record per lead, earliest date first", () => {
    const result = buildMySalesRecords([
      row("old", "a", "2026-12-01T01:00:00Z", { followUpAt: "2026-12-02" }),
      row("new", "a", "2026-12-25T01:00:00Z", { followUpAt: "2026-12-30" }),
      row("overdue", "b", "2026-12-10T01:00:00Z", { followUpAt: "2026-12-20" }),
      row("none", "c", "2026-12-25T01:00:00Z")
    ], "합성 담당", now);
    expect(result.upcoming.map((item) => item.id)).toEqual(["overdue", "new"]);
  });
});
