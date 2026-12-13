import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createMapLayerRunTracker } from "../components/kakao-address-map";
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
  it("ignores a cancelled placement, recovers on the current marker, and clears after failure", async () => {
    const tracker = createMapLayerRunTracker();
    let pending = true;
    let visibleMarkers = 0;
    const deferred = () => {
      let resolve!: () => void;
      let reject!: () => void;
      const promise = new Promise<void>((onResolve, onReject) => { resolve = onResolve; reject = onReject; });
      return { promise, reject, resolve };
    };
    const place = async (work: Promise<void>, cancelled: () => boolean) => {
      const run = tracker.begin();
      pending = true;
      try {
        await work;
        if (!cancelled()) visibleMarkers += 1;
      } catch {
        // The component switches to its fallback in this branch.
      } finally {
        if (tracker.canFinish(run, cancelled())) pending = false;
      }
    };

    const first = deferred();
    let firstCancelled = false;
    const firstPlacement = place(first.promise, () => firstCancelled);
    firstCancelled = true;
    const second = deferred();
    const secondPlacement = place(second.promise, () => false);

    first.resolve();
    await firstPlacement;
    expect({ pending, visibleMarkers }).toEqual({ pending: true, visibleMarkers: 0 });

    second.resolve();
    await secondPlacement;
    expect({ pending, visibleMarkers }).toEqual({ pending: false, visibleMarkers: 1 });

    const failed = deferred();
    const failedPlacement = place(failed.promise, () => false);
    failed.reject();
    await failedPlacement;
    expect(pending).toBe(false);
  });

  it("replans lead clusters after the viewport has been fitted", () => {
    const source = readFileSync("components/kakao-address-map.tsx", "utf8");
    const viewportFrame = source.slice(source.indexOf("window.requestAnimationFrame(() => {", source.indexOf("const fitViewport")), source.indexOf("mapViewportReadyRef.current = true"));

    expect(viewportFrame.indexOf("fitViewport()")).toBeLessThan(viewportFrame.indexOf("applyLeadClusters()"));
  });
});
