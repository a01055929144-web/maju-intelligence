import { haversineMeters } from "./distance";

/**
 * 영업 단가표 돌리기 동선(2026-12-14 대표: 동을 쪼개 하루 한 구역, 기사가 휴대폰을 켜면 들를 곳을 순서대로).
 * 가까운 곳부터 잇고(최근접) 2-opt로 꼬인 구간을 풀어 이동 거리를 줄인다. 같은 건물·바로 옆(40m 이내)은 붙여서 표시.
 * 지도 API 없이 직선거리로 계산한다 — 한 동 안의 짧은 동선이라 충분하고, 실제 길안내는 기사 휴대폰 지도 앱이 한다.
 */
export type VisitPoint = { id: string; lat: number; lng: number };
export type OrderedVisit = VisitPoint & { order: number; fromPrevMeters: number; sameSpotAsPrev: boolean };

export const SAME_SPOT_METERS = 40;
export const MAX_PLAN_VISITS = 60;

const dist = (a: VisitPoint, b: VisitPoint) => haversineMeters(a.lat, a.lng, b.lat, b.lng);

function routeLength(route: VisitPoint[]) {
  let total = 0;
  for (let i = 1; i < route.length; i += 1) total += dist(route[i - 1], route[i]);
  return total;
}

/** 시작점: 주어지면 그곳에서 가장 가까운 매장, 없으면 무리의 가장자리(중심에서 가장 먼 매장). */
function startIndex(points: VisitPoint[], start?: { lat: number; lng: number }) {
  if (start) {
    let best = 0;
    points.forEach((p, i) => { if (dist(p, { id: "", ...start }) < dist(points[best], { id: "", ...start })) best = i; });
    return best;
  }
  const center = { id: "", lat: points.reduce((s, p) => s + p.lat, 0) / points.length, lng: points.reduce((s, p) => s + p.lng, 0) / points.length };
  let best = 0;
  points.forEach((p, i) => { if (dist(p, center) > dist(points[best], center)) best = i; });
  return best;
}

export function orderVisits(input: readonly VisitPoint[], start?: { lat: number; lng: number }): OrderedVisit[] {
  const points = input.slice(0, MAX_PLAN_VISITS);
  if (!points.length) return [];
  const left = [...points];
  const route = left.splice(startIndex(left, start), 1);
  while (left.length) {
    const last = route[route.length - 1];
    let best = 0;
    for (let i = 1; i < left.length; i += 1) if (dist(last, left[i]) < dist(last, left[best])) best = i;
    route.push(left.splice(best, 1)[0]);
  }
  // 2-opt: 두 구간을 뒤집어 더 짧아지면 바꾼다(시작점은 고정).
  let improved = true;
  for (let pass = 0; improved && pass < 20; pass += 1) {
    improved = false;
    for (let i = 1; i < route.length - 1; i += 1) {
      for (let k = i + 1; k < route.length; k += 1) {
        const before = dist(route[i - 1], route[i]) + (k + 1 < route.length ? dist(route[k], route[k + 1]) : 0);
        const after = dist(route[i - 1], route[k]) + (k + 1 < route.length ? dist(route[i], route[k + 1]) : 0);
        if (after + 0.01 < before) {
          const reversed = route.slice(i, k + 1).reverse();
          route.splice(i, k - i + 1, ...reversed);
          improved = true;
        }
      }
    }
  }
  return route.map((p, index) => {
    const fromPrevMeters = index ? Math.round(dist(route[index - 1], p)) : 0;
    return { ...p, order: index + 1, fromPrevMeters, sameSpotAsPrev: index > 0 && fromPrevMeters <= SAME_SPOT_METERS };
  });
}

export function totalMeters(route: readonly VisitPoint[]) {
  return Math.round(routeLength([...route]));
}

/** 한 동에 리드가 많을 때 하루치 n곳을 고른다: 매장이 가장 몰린 곳(300m 안 이웃이 가장 많은 매장)에서 시작해 가까운 곳을 이어 뭉친 묶음을 만든다. */
export function pickNearestChain(input: readonly VisitPoint[], n: number): VisitPoint[] {
  if (input.length <= n) return [...input];
  const left = input.slice(0, 2000);
  let densest = 0, most = -1;
  left.forEach((p, i) => {
    const near = left.reduce((count, other) => count + (dist(p, other) <= 300 ? 1 : 0), 0);
    if (near > most) { most = near; densest = i; }
  });
  const chain = left.splice(densest, 1);
  while (chain.length < n && left.length) {
    const last = chain[chain.length - 1];
    let best = 0;
    for (let i = 1; i < left.length; i += 1) if (dist(last, left[i]) < dist(last, left[best])) best = i;
    chain.push(left.splice(best, 1)[0]);
  }
  return chain;
}


/** 우선 매장 근처로 하루치를 채울 때: 기준점에서 가까운 순으로 n곳. */
export function nearestTo(input: readonly VisitPoint[], from: { lat: number; lng: number }, n: number): VisitPoint[] {
  if (n <= 0) return [];
  return [...input].sort((a, b) => dist(a, { id: "", ...from }) - dist(b, { id: "", ...from })).slice(0, n);
}
