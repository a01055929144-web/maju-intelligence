import { describe, expect, it } from "vitest";
import { createMapLayerRunTracker, scheduleMapViewportRefresh } from "../components/kakao-address-map";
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

  it("ignores a cancelled late frame and replans after the current viewport settles without idle", () => {
    const timers = new Map<number, () => void>();
    const frames = new Map<number, () => void>();
    let nextId = 1;
    const clock = {
      cancelAnimationFrame: (id: number) => { frames.delete(id); },
      clearTimeout: (id: number) => { timers.delete(id); },
      requestAnimationFrame: (callback: () => void) => { const id = nextId++; frames.set(id, callback); return id; },
      setTimeout: (callback: () => void) => { const id = nextId++; timers.set(id, callback); return id; }
    };
    const events: string[] = [];
    let firstCancelled = false;
    const schedule = (label: string, isCancelled: () => boolean) => scheduleMapViewportRefresh({
      applyLeadClusters: () => events.push(`${label}:clusters`),
      fitViewport: () => events.push(`${label}:fit`),
      isCancelled,
      markReady: () => events.push(`${label}:ready`),
      relayout: () => events.push(`${label}:relayout`)
    }, clock);

    const cancelFirst = schedule("first", () => firstCancelled);
    timers.get(1)?.();
    frames.get(2)?.();
    firstCancelled = true;
    cancelFirst();
    frames.get(3)?.();

    schedule("second", () => false);
    timers.get(4)?.();
    frames.get(5)?.();
    expect(events).toEqual(["first:relayout", "first:fit", "second:relayout", "second:fit"]);
    frames.get(6)?.();
    expect(events).toEqual(["first:relayout", "first:fit", "second:relayout", "second:fit", "second:clusters", "second:ready"]);
  });
});
