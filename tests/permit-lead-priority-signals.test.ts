import { afterEach, describe, expect, it, vi } from "vitest";
import { attachPermitLeadPrioritySignals } from "../lib/store/08-permit-lead-priority";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("permit lead priority response signals", () => {
  it("keeps old responses untouched while both company features are off", async () => {
    const leads = [{ id: "lead-off" }];
    const loadRows = vi.fn(async () => []);

    expect(await attachPermitLeadPrioritySignals("company-off", leads, loadRows)).toBe(leads);
    expect(loadRows).not.toHaveBeenCalled();
  });

  it("does not treat a Kakao place attempt as a completed web search", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-29T00:00:00+09:00"));
    vi.stubEnv("FEATURE_LEAD_VISIT_NEEDED_PRIORITY_COMPANY_IDS", "company-on");
    vi.stubEnv("FEATURE_LEAD_NEW_STORE_PRIORITY_COMPANY_IDS", "company-on");

    const [lead] = await attachPermitLeadPrioritySignals("company-on", [{
      id: "lead-on",
      kakaoMatchAttempted: true,
      openDate: "2026-11-01"
    }], async () => [{ lead_id: "lead-on", result: { candidates: [] } }]);

    expect(lead).toMatchObject({
      newStoreAgeDays: 28,
      priorityBonus: 10,
      priorityReasons: ["개업 28일"]
    });
    expect(lead.visitNeeded).toBeUndefined();
  });
});
