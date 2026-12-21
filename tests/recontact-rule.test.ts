import { describe, expect, it } from "vitest";
import { nextRecontactDate, validRecontactRules } from "../domains/lead/recontact-rule";

describe("CX-S2 company recontact rules", () => {
  it("keeps an absent rule unset and respects Korea calendar boundaries", () => {
    expect(nextRecontactDate("2026-12-31", undefined)).toBeNull();
    expect(nextRecontactDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(nextRecontactDate("2028-02-28", 1)).toBe("2028-02-29");
    expect(nextRecontactDate("2026-12-21", 0)).toBe("2026-12-21");
  });
  it("rejects unknown results, fractional and out-of-range days", () => {
    expect(validRecontactRules({ "단가표 전달": 7 })).toBe(true);
    expect(validRecontactRules({ "단가표 전달": 366 })).toBe(false);
    expect(validRecontactRules({ "단가표 전달": 0.5 })).toBe(false);
    expect(validRecontactRules({ "다른 결과": 3 })).toBe(false);
  });
});
