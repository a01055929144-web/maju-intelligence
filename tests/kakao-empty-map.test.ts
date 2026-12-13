import { describe, expect, it } from "vitest";
import { createMapLayerRunTracker, scheduleMapViewportRefresh } from "../components/kakao-address-map";
import { planMarkers, type MapViewBox } from "../domains/route/markers";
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

  it("restores marker overlays when delayed bounds arrive before the fallback frame or a later idle", () => {
    const points = Array.from({ length: 300 }, (_, index) => ({ id: `lead-${index}`, lat: 37.5 + (index % 50) * 0.0001, lng: 127 + Math.floor(index / 50) * 0.0001 }));
    const emptyView: MapViewBox = { east: 129.2, north: 35.3, south: 35.1, west: 129 };
    const markerView: MapViewBox = { east: 127.2, north: 37.7, south: 37.4, west: 126.8 };
    const frames: Array<() => void> = [];
    let view = emptyView;
    let visibleMarkers = 0;
    let visibleClusters = 0;
    const render = () => {
      const plan = planMarkers(points, 7, view);
      visibleMarkers = plan.single.size;
      visibleClusters = plan.clusters.length;
    };
    const clock = {
      cancelAnimationFrame: (id: number) => { frames[id] = () => undefined; },
      clearTimeout: () => undefined,
      requestAnimationFrame: (callback: () => void) => { frames.push(callback); return frames.length - 1; },
      setTimeout: (callback: () => void) => { callback(); return 1; }
    };

    scheduleMapViewportRefresh({ applyLeadClusters: render, fitViewport: () => undefined, isCancelled: () => false, markReady: () => undefined, relayout: () => undefined }, clock);
    frames[0]();
    view = markerView;
    frames[1]();
    expect(visibleMarkers + visibleClusters).toBeGreaterThan(0);

    view = emptyView;
    scheduleMapViewportRefresh({ applyLeadClusters: render, fitViewport: () => undefined, isCancelled: () => false, markReady: () => undefined, relayout: () => undefined }, clock);
    frames[2]();
    frames[3]();
    expect({ visibleMarkers, visibleClusters }).toEqual({ visibleMarkers: 0, visibleClusters: 0 });
    view = markerView;
    render(); // Kakao idle listener uses the same cluster renderer after delayed setBounds.
    expect(visibleMarkers + visibleClusters).toBeGreaterThan(0);
  });
});
