import { haversineMeters } from "./distance";
import { MAX_PLAN_VISITS, orderVisits } from "./sales-visit-order";
import { isValidKoreanCoordinate } from "../shared/korean-coordinate";

/**
 * 12/27 대표: "차로 가는지 걸어서 가는지 해서 시간 대비 타겟 매장을 많이 다녀오는 게 핵심".
 * 쓸 시간 안에 가장 많은 매장을 돌도록 고른다. 매장마다 [넣고 옴](단가표·브로셔) 하는 시간을 더한다.
 * 거리는 직선 × 우회 계수로 어림한다(실제 길은 화면이 따로 그린다). React·지도를 모른다.
 */
export type TravelMode = "walk" | "car";
export type BudgetCandidate = { id: string; lat: number; lng: number; starred?: boolean; openDate?: string | null };
export type BudgetStop = { id: string; lat: number; lng: number; order: number; fromPrevMeters: number; arriveMinute: number };
export type BudgetRoute = { stops: BudgetStop[]; totalMeters: number; totalMinutes: number };

export const TRAVEL_MODES: Record<TravelMode, { label: string; metersPerMinute: number; detour: number; dwellMinutes: number; searchRadiusCapM: number }> = {
  walk: { label: "걸어서", metersPerMinute: 70, detour: 1.3, dwellMinutes: 2, searchRadiusCapM: 2500 },
  car: { label: "차", metersPerMinute: 330, detour: 1.4, dwellMinutes: 4, searchRadiusCapM: 5000 }
};
export const TIME_BUDGETS = [30, 60, 120] as const;
export type TimeBudget = (typeof TIME_BUDGETS)[number];

/** 이동 분(직선 × 우회 ÷ 속도). */
export function travelMinutes(meters: number, mode: TravelMode) {
  const spec = TRAVEL_MODES[mode];
  return (meters * spec.detour) / spec.metersPerMinute;
}

/** 근처 후보를 받을 반경: 쓸 시간의 절반쯤 갔다 올 거리, 모드별 상한. */
export function searchRadiusMeters(mode: TravelMode, budgetMinutes: number) {
  const spec = TRAVEL_MODES[mode];
  return Math.round(Math.min(spec.searchRadiusCapM, Math.max(500, (spec.metersPerMinute / spec.detour) * budgetMinutes * 0.5)));
}

/** 개업 4주 안(거래처가 굳기 전)이면 true. */
export function isFreshOpening(openDate: string | null | undefined, today: Date) {
  if (!openDate || !/^\d{4}-\d{2}-\d{2}/.test(openDate)) return false;
  const days = (today.getTime() - new Date(`${openDate.slice(0, 10)}T00:00:00+09:00`).getTime()) / 86_400_000;
  return days >= 0 && days <= 28;
}

/**
 * 욕심쟁이(greedy): 지금 자리에서 "가치 ÷ (이동 + 넣는 시간)"이 가장 큰 곳을 차례로 고르고, 시간이 다 차면 멈춘다.
 * 가치는 1(모든 매장) + 개업 4주 0.5 + ★ 0.3 — 이동 효율이 먼저라 가까운 곳이 대부분 이긴다.
 * 고른 뒤 가까운 순 + 2-opt로 순서를 다시 다듬고, 다듬은 순서로 시간을 다시 재서 넘치면 끝에서 뺀다.
 */
export function planTimeBudgetRoute(
  start: { lat: number; lng: number },
  candidates: readonly BudgetCandidate[],
  options: { mode: TravelMode; budgetMinutes: number; today?: Date; visited?: ReadonlySet<string> }
): BudgetRoute {
  const empty = { stops: [], totalMeters: 0, totalMinutes: 0 };
  if (!isValidKoreanCoordinate(start.lat, start.lng) || options.budgetMinutes <= 0) return empty;
  const today = options.today ?? new Date();
  const spec = TRAVEL_MODES[options.mode];
  const pool = Array.from(new Map(candidates
    .filter((item) => !options.visited?.has(item.id) && isValidKoreanCoordinate(item.lat, item.lng))
    .map((item) => [item.id, item])).values());
  const value = (item: BudgetCandidate) => 1 + (isFreshOpening(item.openDate, today) ? 0.5 : 0) + (item.starred ? 0.3 : 0);
  const picked: BudgetCandidate[] = [];
  let here = start;
  let elapsed = 0;
  while (pool.length && picked.length < MAX_PLAN_VISITS) {
    let bestIndex = -1, bestScore = -1, bestCost = 0;
    pool.forEach((item, index) => {
      const cost = travelMinutes(haversineMeters(here.lat, here.lng, item.lat, item.lng), options.mode) + spec.dwellMinutes;
      const score = value(item) / cost;
      if (score > bestScore) { bestScore = score; bestIndex = index; bestCost = cost; }
    });
    if (bestIndex < 0 || elapsed + bestCost > options.budgetMinutes) break;
    const [next] = pool.splice(bestIndex, 1);
    picked.push(next);
    elapsed += bestCost;
    here = next;
  }
  if (!picked.length) return empty;
  const ordered = orderVisits(picked.map(({ id, lat, lng }) => ({ id, lat, lng })), start);
  const stops: BudgetStop[] = [];
  let prev = start, minutes = 0, meters = 0;
  for (const stop of ordered) {
    const leg = Math.round(haversineMeters(prev.lat, prev.lng, stop.lat, stop.lng));
    const next = minutes + travelMinutes(leg, options.mode) + spec.dwellMinutes;
    if (next > options.budgetMinutes) break;
    minutes = next; meters += leg;
    stops.push({ arriveMinute: Math.round(minutes - spec.dwellMinutes), fromPrevMeters: leg, id: stop.id, lat: stop.lat, lng: stop.lng, order: stops.length + 1 });
    prev = stop;
  }
  return { stops, totalMeters: meters, totalMinutes: Math.round(minutes) };
}
