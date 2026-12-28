import { describe, expect, it } from "vitest";
import { compareActiveLeads, getLeadWorkflowTab, leadWorkflowPageMode, parseLeadWorkflowTab } from "../domains/lead/workflow-tab";

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

describe("getLeadWorkflowTab", () => {
  it("splits untouched leads by opening date", () => {
    expect(getLeadWorkflowTab({ openDate: daysAgo(10), status: "신규 수집" })).toBe("new");
    expect(getLeadWorkflowTab({ openDate: daysAgo(200), status: "신규 수집" })).toBe("existing");
    expect(getLeadWorkflowTab({ status: "영업" })).toBe("existing");
  });

  it("keeps touched leads in 진행 중 regardless of date", () => {
    expect(getLeadWorkflowTab({ openDate: daysAgo(10), status: "신규 수집" }, true)).toBe("active");
    expect(getLeadWorkflowTab({ lastContactAt: "2026-12-01T00:00:00Z", openDate: daysAgo(200), status: "신규 수집" })).toBe("active");
    expect(getLeadWorkflowTab({ openDate: daysAgo(400), status: "DM 발송" })).toBe("active");
    expect(getLeadWorkflowTab({ status: "견적 요청" })).toBe("active");
    expect(getLeadWorkflowTab({ status: "재연락 예정" })).toBe("active");
  });

  it("moves 계약·거절·제외·보류 to 끝난 리드 even when starred", () => {
    for (const status of ["전환 진행", "거절", "제외", "검토 필요"]) expect(getLeadWorkflowTab({ status }, true)).toBe("closed");
  });
});

describe("tab parsing and ordering", () => {
  it("reads ?tab and old ?type links", () => {
    expect(parseLeadWorkflowTab("active")).toBe("active");
    expect(parseLeadWorkflowTab(null, "keyword")).toBe("existing");
    expect(parseLeadWorkflowTab("bogus", "permit")).toBe("new");
    expect(leadWorkflowPageMode("new")).toBe("permit");
    expect(leadWorkflowPageMode("active")).toBe("keyword");
  });

  it("orders 진행 중 by ★ then the earliest next contact date", () => {
    const rows = [
      { id: "late", followUpAt: "2026-12-30", starred: false },
      { id: "none", followUpAt: undefined, starred: false },
      { id: "overdue", followUpAt: "2026-12-20", starred: false },
      { id: "star", followUpAt: undefined, starred: true }
    ];
    expect([...rows].sort(compareActiveLeads).map((row) => row.id)).toEqual(["star", "overdue", "late", "none"]);
  });
});

describe("leadNewOpeningCutoffDate", () => {
  it("is 90 days before today as YYYY-MM-DD", async () => {
    const { leadNewOpeningCutoffDate, LEAD_WORKFLOW_FETCH_LIMIT } = await import("../domains/lead/workflow-tab");
    expect(leadNewOpeningCutoffDate(new Date("2026-12-26T03:00:00Z"))).toBe("2026-09-27");
    expect(LEAD_WORKFLOW_FETCH_LIMIT.new).toBeGreaterThan(1000);
    expect(LEAD_WORKFLOW_FETCH_LIMIT.closed).toBeLessThanOrEqual(300);
  });
});
