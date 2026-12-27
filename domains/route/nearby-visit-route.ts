import { haversineMeters } from "./distance";
import { orderVisits } from "./sales-visit-order";
import { isValidKoreanCoordinate } from "../shared/korean-coordinate";

/**
 * 12/27 대표: "지도에서 현위치에서 방문하는 동선". 내 위치 근처 후보 중 ★ 먼저·가까운 순으로 최대 10곳을 고르고,
 * 내 위치에서 출발해 가까운 곳부터 잇는다(2-opt로 꼬인 구간 풀기). 직선거리 — 실제 길안내는 카카오내비가 한다.
 * 이미 들른 곳(visited)은 빼고 다시 짠다. React·지도를 모른다.
 */
export type NearbyVisitCandidate = { id: string; lat: number; lng: number; starred: boolean; distanceM: number };
export type NearbyVisitStop = { id: string; lat: number; lng: number; order: number; fromPrevMeters: number };
export type NearbyVisitRoute = { stops: NearbyVisitStop[]; totalMeters: number };

export const NEARBY_VISIT_ROUTE_MAX = 10;

export function planNearbyVisitRoute(
  start: { lat: number; lng: number },
  candidates: readonly NearbyVisitCandidate[],
  visited: ReadonlySet<string> = new Set(),
  max = NEARBY_VISIT_ROUTE_MAX
): NearbyVisitRoute {
  if (!isValidKoreanCoordinate(start.lat, start.lng)) return { stops: [], totalMeters: 0 };
  const picked = candidates
    .filter((item) => !visited.has(item.id) && isValidKoreanCoordinate(item.lat, item.lng))
    .slice()
    .sort((a, b) => Number(b.starred) - Number(a.starred) || a.distanceM - b.distanceM)
    .slice(0, Math.max(0, max));
  if (!picked.length) return { stops: [], totalMeters: 0 };
  const ordered = orderVisits(picked.map(({ id, lat, lng }) => ({ id, lat, lng })), start);
  const stops = ordered.map((stop, index) => ({
    fromPrevMeters: index ? stop.fromPrevMeters : Math.round(haversineMeters(start.lat, start.lng, stop.lat, stop.lng)),
    id: stop.id, lat: stop.lat, lng: stop.lng, order: stop.order
  }));
  return { stops, totalMeters: stops.reduce((sum, stop) => sum + stop.fromPrevMeters, 0) };
}

/** 걸음 기준 대략 시간(분당 70m). 1분 미만은 1분. */
export function walkingMinutes(meters: number) {
  return Math.max(1, Math.round(meters / 70));
}

/** "450m" / "1.2km". */
export function formatRouteDistance(meters: number) {
  return meters < 1000 ? `${Math.round(meters)}m` : `${(meters / 1000).toFixed(1)}km`;
}
