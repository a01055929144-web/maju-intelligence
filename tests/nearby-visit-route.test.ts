import { describe, expect, it } from "vitest";
import { formatRouteDistance, planNearbyVisitRoute, walkingMinutes } from "../domains/route/nearby-visit-route";

const me = { lat: 37.5000, lng: 127.0000 };
const c = (id: string, lat: number, lng: number, starred = false, distanceM = 100) => ({ id, lat, lng, starred, distanceM });

describe("12/27 현위치 방문 동선", () => {
  it("내 위치에서 가까운 곳부터 잇고, 첫 구간은 내 위치에서 잰다", () => {
    const route = planNearbyVisitRoute(me, [c("far", 37.5030, 127.0, false, 330), c("near", 37.5010, 127.0, false, 110), c("mid", 37.5020, 127.0, false, 220)]);
    expect(route.stops.map((s) => s.id)).toEqual(["near", "mid", "far"]);
    expect(route.stops[0].fromPrevMeters).toBeGreaterThan(100);
    expect(route.totalMeters).toBeGreaterThan(300);
  });
  it("★를 먼저 고르고 최대 개수만 담는다", () => {
    const many = Array.from({ length: 12 }, (_, i) => c(`n${i}`, 37.5 + i * 0.0005, 127.0, false, 50 + i));
    const route = planNearbyVisitRoute(me, [...many, c("star", 37.509, 127.0, true, 1000)], new Set(), 5);
    expect(route.stops).toHaveLength(5);
    expect(route.stops.map((s) => s.id)).toContain("star");
  });
  it("들른 곳과 잘못된 좌표는 빼고, 내 위치가 없으면 빈 동선", () => {
    const route = planNearbyVisitRoute(me, [c("a", 37.501, 127.0), c("b", 37.502, 127.0), c("bad", 12, 1)], new Set(["a"]));
    expect(route.stops.map((s) => s.id)).toEqual(["b"]);
    expect(planNearbyVisitRoute({ lat: 0, lng: 0 }, [c("a", 37.501, 127.0)]).stops).toEqual([]);
  });
  it("거리·걸음 시간 표시", () => {
    expect(formatRouteDistance(450)).toBe("450m");
    expect(formatRouteDistance(1234)).toBe("1.2km");
    expect(walkingMinutes(20)).toBe(1);
    expect(walkingMinutes(700)).toBe(10);
  });
});
