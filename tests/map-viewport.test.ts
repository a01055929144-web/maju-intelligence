import { describe, expect, it } from "vitest";
import { formatViewportBoundsParam, padViewportBounds, parseViewportBoundsParam, scopeMapList, shouldRefetchViewport, viewportContains } from "../domains/route/map-viewport";

const view = { neLat: 37.6, neLng: 127.1, swLat: 37.5, swLng: 127.0 };

describe("map viewport", () => {
  it("완전 캐시도 경계 포함으로 걸러 내고 미확정 좌표와 영역 밖을 구분한다", () => {
    const rows = [
      { lat: 37.5, lng: 127 }, { lat: 37.6, lng: 127.1 },
      { lat: 37.61, lng: 127.02 }, { lat: 0, lng: 0 }, { lat: NaN, lng: 127 }, {}
    ];
    expect(scopeMapList(rows, view, row => row)).toEqual({ inside: rows.slice(0, 2), pending: 3, total: 6 });
    expect(scopeMapList(rows, null, row => row)).toEqual({ inside: [], pending: 3, total: 6 });
  });

  it("주소 해석이 끝난 곳만 지도 안 수에 추가한다", () => {
    const rows = ["확인", "대기"];
    const resolved = new Map([["확인", { lat: 37.55, lng: 127.05 }]]);
    expect(scopeMapList(rows, view, address => ({ address }), resolved)).toEqual({ inside: ["확인"], pending: 1, total: 2 });
    expect(scopeMapList(rows, view, address => ({ address, lat: 37.8, lng: 127 }), resolved).inside).toEqual([]);
  });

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
