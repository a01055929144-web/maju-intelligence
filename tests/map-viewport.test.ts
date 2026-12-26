import { describe, expect, it } from "vitest";
import { formatViewportBoundsParam, padViewportBounds, parseViewportBoundsParam, shouldRefetchViewport, viewportContains } from "../domains/route/map-viewport";

const view = { neLat: 37.6, neLng: 127.1, swLat: 37.5, swLng: 127.0 };

describe("map viewport", () => {
  it("pads 30% on each side and round-trips the query value", () => {
    const padded = padViewportBounds(view);
    expect(padded).toEqual({ neLat: 37.63, neLng: 127.13, swLat: 37.47, swLng: 126.97 });
    expect(parseViewportBoundsParam(formatViewportBoundsParam(padded))).toEqual(padded);
    expect(viewportContains(padded, view)).toBe(true);
  });

  it("refetches only when leaving the fetched box or zooming inside a truncated result", () => {
    const bounds = padViewportBounds(view);
    const nudged = { neLat: 37.61, neLng: 127.11, swLat: 37.51, swLng: 127.01 };
    const outside = { neLat: 37.8, neLng: 127.3, swLat: 37.7, swLng: 127.2 };
    expect(shouldRefetchViewport(null, view)).toBe(true);
    expect(shouldRefetchViewport({ bounds, truncated: false, viewport: view }, nudged)).toBe(false);
    expect(shouldRefetchViewport({ bounds, truncated: false, viewport: view }, outside)).toBe(true);
    expect(shouldRefetchViewport({ bounds, truncated: true, viewport: view }, nudged)).toBe(true);
    expect(shouldRefetchViewport({ bounds, truncated: true, viewport: view }, view)).toBe(false);
  });

  it("ignores broken or out-of-Korea bounds", () => {
    expect(parseViewportBoundsParam("37.6,127,37.5,127.1")).toBeNull();
    expect(parseViewportBoundsParam("1,2,3,4")).toBeNull();
    expect(parseViewportBoundsParam("a,b,c,d")).toBeNull();
    expect(parseViewportBoundsParam(null)).toBeNull();
  });
});
