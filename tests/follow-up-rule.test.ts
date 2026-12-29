import { afterEach, expect, it } from "vitest";
import { fieldContactHolidayDates, nextFieldContactFollowUp, recontactBucket } from "@/domains/lead/follow-up-rule";
import { isFeatureEnabled } from "@/lib/feature-flags";

afterEach(() => { delete process.env.FEATURE_FIELD_CONTACT_V1; delete process.env.FEATURE_FIELD_CONTACT_V1_COMPANY_IDS; });

it("groups local follow-up dates without shifting them at the UTC boundary", () => {
  expect(recontactBucket("2026-12-01T23:00:00+09:00", "2026-12-02")).toBe("overdue");
  expect(recontactBucket("2026-12-02T09:00:00+09:00", "2026-12-02")).toBe("today");
  expect(recontactBucket("2026-12-03T09:00:00+09:00", "2026-12-02")).toBe("upcoming");
  expect(recontactBucket(null, "2026-12-02")).toBeNull();
});

it("keeps recontact v1 off outside the explicitly listed company", () => {
  expect(isFeatureEnabled("FIELD_CONTACT_V1", "company-a")).toBe(false);
  process.env.FEATURE_FIELD_CONTACT_V1_COMPANY_IDS = "company-b";
  expect(isFeatureEnabled("FIELD_CONTACT_V1", "company-a")).toBe(false);
  expect(isFeatureEnabled("FIELD_CONTACT_V1", "company-b")).toBe(true);
});

it("schedules material follow-ups and shifts weekends and company holidays", () => {
  expect(nextFieldContactFollowUp("2026-12-02T02:00:00Z", "representative", true)).toBe("2026-12-07T09:00:00+09:00");
  expect(nextFieldContactFollowUp("2026-12-02T02:00:00Z", "staff", true, ["2026-12-04"])).toBe("2026-12-07T09:00:00+09:00");
  expect(nextFieldContactFollowUp("2026-12-04T02:00:00Z", "absent", false)).toBe("2026-12-07T09:00:00+09:00");
});

it("expands configured fixed and one-off holidays before scheduling", () => {
  const dates = fieldContactHolidayDates([
    { kind: "fixed", month: 12, day: 4, weekday: null, holiday_date: null },
    { kind: "date", month: null, day: null, weekday: null, holiday_date: "2026-12-07" }
  ], "2026-12-02T02:00:00Z");
  expect(nextFieldContactFollowUp("2026-12-02T02:00:00Z", "staff", true, dates)).toBe("2026-12-08T09:00:00+09:00");
});
