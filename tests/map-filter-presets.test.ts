import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseMapFilterPresetFilters } from "../lib/map-filter-presets";

const routeSource = readFileSync("app/api/map/filter-presets/route.ts", "utf8");
const storeSource = readFileSync("lib/store.ts", "utf8");

describe("map filter presets", () => {
  it("accepts only the supported filter payload", () => {
    expect(parseMapFilterPresetFilters({ areaRange: { minSqm: 99.17, maxSqm: 33.06 }, excludeClosedStores: true, gradeFilter: "A", industry: "한식", leadType: "sales", reminderOnly: false, stage: "contacted" })).toEqual({
      areaRange: { minSqm: 33.06, maxSqm: 99.17 }, excludeClosedStores: true, gradeFilter: "A", industry: "한식", leadType: "sales", reminderOnly: false, stage: "contacted"
    });
    expect(parseMapFilterPresetFilters({ excludeClosedStores: true, gradeFilter: "all", industry: "", leadType: "all", reminderOnly: false, stage: "" })?.areaRange).toEqual({});
    expect(parseMapFilterPresetFilters({ areaRange: { minSqm: -1 }, excludeClosedStores: true, gradeFilter: "all", industry: "", leadType: "all", reminderOnly: false, stage: "" })).toBeNull();
    expect(parseMapFilterPresetFilters({ gradeFilter: "admin" })).toBeNull();
  });

  it("derives tenant and actor identity only from the verified customer session", () => {
    expect(routeSource).toContain("getCustomerSession()");
    expect(routeSource).toContain("session.companyId");
    expect(routeSource).toContain("`app_user:${session.userId}`");
    expect(routeSource).toContain("`legacy_owner:${session.companyId}`");
    expect(routeSource).toContain('message: "actor_identity_required"');
    expect(routeSource).not.toContain("body?.companyId");
    expect(routeSource).not.toContain("body?.actorKey");
  });

  it("keeps expansion candidates out of automatic collection", () => {
    expect(storeSource).toContain('getCompanyLeadSearchRegions(companyId, "assigned")');
    expect(storeSource).toContain('options.mode === "manual" && isMapFilterPersistenceEnabled()');
    expect(storeSource).toContain('getCompanyLeadSearchRegions(companyId, "expansion_candidate")');
  });
});
