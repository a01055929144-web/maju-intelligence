import { haversineMeters } from "./distance";

/**
 * 12/28 대표 "걸어서·차 둘 다 정확하지 않다": 목록 줄마다 보이던 거리·시간은 직선 어림이었다.
 * 실제 길(카카오·TMAP)이 오면 그 길을 매장 지점마다 잘라 구간 거리·시간을 낸다. React·지도를 모른다.
 * path는 출발점 → 매장1 → 매장2 … 순서로 이어진 길 좌표다.
 */
export type RoadLeg = { meters: number; minutes: number };

export function splitRoadPathByStops(
  path: ReadonlyArray<{ lat: number; lng: number }>,
  stops: ReadonlyArray<{ lat: number; lng: number }>,
  totals: { distanceM: number; durationSec: number }
): RoadLeg[] | null {
  if (path.length < 2 || !stops.length || totals.distanceM <= 0) return null;
  const cumulative = [0];
  for (let index = 1; index < path.length; index += 1) {
    cumulative.push(cumulative[index - 1] + haversineMeters(path[index - 1].lat, path[index - 1].lng, path[index].lat, path[index].lng));
  }
  const pathLength = cumulative[cumulative.length - 1];
  if (pathLength <= 0) return null;
  // 길 좌표 합과 길찾기가 준 총거리가 조금 다를 수 있어 비율로 맞춘다.
  const scale = totals.distanceM / pathLength;
  const secondsPerMeter = totals.durationSec > 0 ? totals.durationSec / totals.distanceM : 0;
  const legs: RoadLeg[] = [];
  let from = 0;
  let previousAt = 0;
  for (const stop of stops) {
    // 앞 매장 다음부터 이 매장에 가장 가까운 길 좌표(순서를 거꾸로 거슬러 가지 않는다).
    let best = from;
    let bestDistance = Infinity;
    for (let index = from; index < path.length; index += 1) {
      const distance = haversineMeters(path[index].lat, path[index].lng, stop.lat, stop.lng);
      if (distance < bestDistance) { bestDistance = distance; best = index; }
    }
    // 길이 매장에서 너무 멀면(길찾기 실패·다른 길) 믿지 않는다.
    if (bestDistance > 300) return null;
    const meters = Math.max(0, (cumulative[best] - previousAt) * scale);
    legs.push({ meters: Math.round(meters), minutes: secondsPerMeter ? Math.max(1, Math.round((meters * secondsPerMeter) / 60)) : 0 });
    previousAt = cumulative[best];
    from = best;
  }
  return legs;
}

/** 같은 건물(아주 가까움)이면 거리 대신 "같은 건물"로 보인다. */
export const SAME_BUILDING_METERS = 15;
