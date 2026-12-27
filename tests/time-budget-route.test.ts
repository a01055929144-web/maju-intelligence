import { describe, expect, it } from "vitest";
import { isFreshOpening, planTimeBudgetRoute, searchRadiusMeters, travelMinutes } from "../domains/route/time-budget-route";

const me = { lat: 37.5, lng: 127.0 };
const grid = Array.from({ length: 40 }, (_, i) => ({ id: `s${i}`, lat: 37.5 + (i % 8) * 0.0009, lng: 127.0 + Math.floor(i / 8) * 0.0011 }));
const today = new Date("2026-12-27T09:00:00+09:00");

describe("12/27 시간 대비 최다 매장 동선", () => {
  it("쓸 시간이 길수록, 차일수록 더 많이 돈다", () => {
    const walk30 = planTimeBudgetRoute(me, grid, { budgetMinutes: 30, mode: "walk", today });
    const walk60 = planTimeBudgetRoute(me, grid, { budgetMinutes: 60, mode: "walk", today });
    const car60 = planTimeBudgetRoute(me, grid, { budgetMinutes: 60, mode: "car", today });
    expect(walk30.stops.length).toBeGreaterThan(3);
    expect(walk60.stops.length).toBeGreaterThan(walk30.stops.length);
    expect(walk60.totalMinutes).toBeLessThanOrEqual(60);
    // 촘촘한 골목은 걸어서가 낫고(넣는 시간이 짧다), 띄엄띄엄 흩어진 곳은 차가 낫다.
    expect(car60.stops.length).toBeGreaterThan(0);
    const spread = Array.from({ length: 30 }, (_, i) => ({ id: `w${i}`, lat: 37.5 + (i % 6) * 0.006, lng: 127.0 + Math.floor(i / 6) * 0.007 }));
    expect(planTimeBudgetRoute(me, spread, { budgetMinutes: 60, mode: "car", today }).stops.length)
      .toBeGreaterThan(planTimeBudgetRoute(me, spread, { budgetMinutes: 60, mode: "walk", today }).stops.length);
  });
  it("멀리 떨어진 한 곳보다 가까운 여러 곳을 고르고, 개업 4주 매장을 조금 더 쳐준다", () => {
    const far = { id: "far", lat: 37.53, lng: 127.0 };
    const fresh = { id: "fresh", lat: 37.5012, lng: 127.0, openDate: "2026-12-20" };
    const old = { id: "old", lat: 37.5011, lng: 127.0, openDate: "2025-01-01" };
    const route = planTimeBudgetRoute(me, [far, old, fresh], { budgetMinutes: 10, mode: "walk", today });
    expect(route.stops.map((s) => s.id)).not.toContain("far");
    expect(route.stops.map((s) => s.id)).toContain("fresh");
  });
  it("들른 곳·잘못된 좌표·위치 없음은 빼고, 시간·반경 계산", () => {
    const route = planTimeBudgetRoute(me, [{ id: "a", lat: 37.501, lng: 127 }, { id: "bad", lat: 12, lng: 1 }], { budgetMinutes: 30, mode: "walk", today, visited: new Set(["a"]) });
    expect(route.stops).toEqual([]);
    expect(planTimeBudgetRoute({ lat: 0, lng: 0 }, grid, { budgetMinutes: 30, mode: "walk" }).stops).toEqual([]);
    expect(Math.round(travelMinutes(700, "walk"))).toBe(13);
    expect(searchRadiusMeters("walk", 60)).toBe(1615);
    expect(searchRadiusMeters("car", 120)).toBe(5000);
    expect(isFreshOpening("2026-12-01", today)).toBe(true);
    expect(isFreshOpening("2026-11-01", today)).toBe(false);
    expect(isFreshOpening(null, today)).toBe(false);
  });
});
