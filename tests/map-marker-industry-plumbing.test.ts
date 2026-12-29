import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("CC29-18 리드 업종 마커 연결", () => {
  it("반경 리드와 전체 리드 모두 기존 업종 분류를 마커에 전달한다", () => {
    const source = readFileSync("components/sales-route-map-workspace.tsx", "utf8");
    const radiusMarkers = source.slice(source.indexOf("const leadRadiusMapMarkers"), source.indexOf("const statusScopedLeadsForMap"));
    const allMarkers = source.slice(source.indexOf("const allLeadsMapMarkers"), source.indexOf("const mapLeadVisibility"));
    expect(radiusMarkers).toContain("industry: lead.industryPrimary || undefined");
    expect(allMarkers).toContain("industry: lead.industryPrimary || undefined");
  });
});
