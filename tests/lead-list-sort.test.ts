import { describe, expect, it } from "vitest";
import { sortLeadList } from "../components/map/lead-list-sort";

describe("map lead list sorting", () => {
  it("uses the same priority bonus as the lead table for the default order", () => {
    const leads = [
      { businessName: "전화 가능", grade: "A" as const, industryPrimary: "한식", openDate: "2026-11-01", phone: "010-1111-2222", priorityBonus: 0 },
      { businessName: "방문 필요", grade: "B" as const, industryPrimary: "한식", openDate: "2026-10-01", priorityBonus: 10 }
    ];
    expect(sortLeadList(leads, "default", "asc").map((lead) => lead.businessName)).toEqual(["방문 필요", "전화 가능"]);
  });
});
