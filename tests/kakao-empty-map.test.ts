import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { shouldShowMarkerGeocodingFailure } from "../lib/map-empty-state";

describe("Kakao map empty-state classification", () => {
  it("does not treat a new company with no stores as a map failure", () => {
    expect(shouldShowMarkerGeocodingFailure({
      found: 0,
      hasRoadPath: false,
      hasSalesAreaBoundary: false,
      markers: []
    })).toBe(false);
    expect(shouldShowMarkerGeocodingFailure({
      found: 0,
      hasRoadPath: false,
      hasSalesAreaBoundary: false,
      markers: [{ tone: "origin" }]
    })).toBe(false);
  });

  it("still reports a real geocoding failure when store markers cannot be placed", () => {
    expect(shouldShowMarkerGeocodingFailure({
      found: 0,
      hasRoadPath: false,
      hasSalesAreaBoundary: false,
      markers: [{ tone: "customer" }]
    })).toBe(true);
  });
});

describe("Kakao map layer readiness", () => {
  it("keeps the loading cover until the current marker placement run finishes", () => {
    const source = readFileSync("components/kakao-address-map.tsx", "utf8");
    const effect = source.slice(source.indexOf("const layerRun = ++layerRunRef.current"), source.indexOf("void placeLayers(map, kakao)"));

    expect(effect.indexOf("setLayersPending(true)")).toBeLessThan(effect.indexOf("await mapWithConcurrency"));
    expect(effect).toContain("layerRunRef.current === layerRun");
    expect(effect).toContain("setLayersPending(false)");
    expect(source).toContain('status === "loading" || layersPending');
  });
});
