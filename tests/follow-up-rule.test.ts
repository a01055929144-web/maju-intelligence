import { afterEach, expect, it } from "vitest";
import { recontactBucket } from "@/domains/lead/follow-up-rule";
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
