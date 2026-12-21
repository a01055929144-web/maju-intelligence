import { describe, expect, it } from "vitest";
import { isPointInMapViewport } from "@/domains/route/map-viewport";

const bounds = { east: 128, north: 38, south: 37, west: 126 };

describe("isPointInMapViewport", () => {
  it("includes every edge of the visible bounds", () => {
    expect(isPointInMapViewport({ lat: 37, lng: 126 }, bounds)).toBe(true);
    expect(isPointInMapViewport({ lat: 38, lng: 128 }, bounds)).toBe(true);
  });

  it("excludes points just outside the bounds", () => {
    expect(isPointInMapViewport({ lat: 36.9999, lng: 127 }, bounds)).toBe(false);
    expect(isPointInMapViewport({ lat: 37.5, lng: 128.0001 }, bounds)).toBe(false);
  });

  it("excludes missing, non-finite, and non-Korean coordinates", () => {
    expect(isPointInMapViewport(undefined, bounds)).toBe(false);
    expect(isPointInMapViewport({ lat: Number.NaN, lng: 127 }, bounds)).toBe(false);
    expect(isPointInMapViewport({ lat: 0, lng: 0 }, bounds)).toBe(false);
  });
});
