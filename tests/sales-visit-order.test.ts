import { describe, expect, it } from "vitest";
import { orderVisits, pickNearestChain, totalMeters } from "../domains/route/sales-visit-order";

// 강남 한 블록 안 가상 좌표(약 100m 간격 격자). 실제 매장 아님.
const grid = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, lat: 37.52 + Math.floor(i / 4) * 0.0009, lng: 127.02 + (i % 4) * 0.0011 }));

describe("영업 동선 순서", () => {
  it("visits every point once and is not longer than the input order", () => {
    const shuffled = [grid[5], grid[0], grid[11], grid[3], grid[8], grid[1], grid[10], grid[6], grid[2], grid[9], grid[4], grid[7]];
    const ordered = orderVisits(shuffled);
    expect(new Set(ordered.map((v) => v.id)).size).toBe(12);
    expect(ordered.map((v) => v.order)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
    expect(totalMeters(ordered)).toBeLessThan(totalMeters(shuffled));
  });

  it("marks the same building as one stop", () => {
    const ordered = orderVisits([{ id: "a", lat: 37.52, lng: 127.02 }, { id: "b", lat: 37.52001, lng: 127.02001 }, { id: "c", lat: 37.523, lng: 127.024 }]);
    const b = ordered.find((v) => v.id === "b")!;
    const a = ordered.find((v) => v.id === "a")!;
    expect(Math.abs(a.order - b.order)).toBe(1);
    expect([a, b].some((v) => v.sameSpotAsPrev)).toBe(true);
  });

  it("picks a compact chain when a dong has more leads than a day", () => {
    const far = { id: "far", lat: 37.6, lng: 127.2 };
    const chain = pickNearestChain([...grid, far], 5);
    expect(chain).toHaveLength(5);
    expect(chain.map((p) => p.id)).not.toContain("far");
  });
});
