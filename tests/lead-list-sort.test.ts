import { describe, expect, it } from "vitest";
import { LEAD_LIST_SORT_OPTIONS, sortLeadList } from "@/components/map/lead-list-sort";

const leads = [
  { businessName: "중간", grade: "", industryPrimary: "", openDate: "", permitDate: "", storeAreaSqm: 50 },
  { businessName: "미확인", grade: "", industryPrimary: "", openDate: "", permitDate: "", storeAreaSqm: undefined },
  { businessName: "작은", grade: "", industryPrimary: "", openDate: "", permitDate: "", storeAreaSqm: 20 }
];

describe("lead list area sort", () => {
  it("offers area and keeps unknown values last in both directions", () => {
    expect(LEAD_LIST_SORT_OPTIONS).toContainEqual({ label: "면적", value: "area" });
    expect(sortLeadList(leads, "area", "asc").map((lead) => lead.businessName)).toEqual(["작은", "중간", "미확인"]);
    expect(sortLeadList(leads, "area", "desc").map((lead) => lead.businessName)).toEqual(["중간", "작은", "미확인"]);
  });
});
