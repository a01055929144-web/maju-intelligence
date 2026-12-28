import { describe, expect, it } from "vitest";
import { splitRoadPathByStops } from "../domains/route/road-legs";

// 합성 좌표만 쓴다. 위도 0.001 ≈ 111m.
const at = (lat: number, lng = 127) => ({ lat: 37 + lat, lng });

describe("splitRoadPathByStops", () => {
  it("실제 길을 매장 지점마다 잘라 구간 거리·시간을 낸다", () => {
    // 출발 → 매장1(동쪽으로 돌아가는 길) → 매장2
    const path = [at(0), at(0, 127.001), at(0.001, 127.001), at(0.001), at(0.002)];
    const stops = [at(0.001), at(0.002)];
    const legs = splitRoadPathByStops(path, stops, { distanceM: 400, durationSec: 360 })!;
    expect(legs).toHaveLength(2);
    expect(legs[0].meters).toBeGreaterThan(legs[1].meters * 2); // 돌아가는 첫 구간이 직선보다 길다
    expect(legs[0].meters + legs[1].meters).toBe(400);
    expect(legs[0].minutes + legs[1].minutes).toBeGreaterThanOrEqual(5);
  });
  it("같은 지점 매장은 0m 구간, 길이 매장에서 멀면 믿지 않는다", () => {
    const path = [at(0), at(0.001)];
    expect(splitRoadPathByStops(path, [at(0.001), at(0.001)], { distanceM: 111, durationSec: 90 })!.map((leg) => leg.meters)).toEqual([111, 0]);
    expect(splitRoadPathByStops(path, [at(0.01)], { distanceM: 111, durationSec: 90 })).toBeNull();
    expect(splitRoadPathByStops([], [at(0.001)], { distanceM: 111, durationSec: 90 })).toBeNull();
  });
});
