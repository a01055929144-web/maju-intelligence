import { orderVisits } from "./sales-visit-order";
import { isValidKoreanCoordinate } from "../shared/korean-coordinate";

/** 12/27 "내가 고른 매장으로 동선": 한 번에 담는 최대 매장 수. */
export const SALES_VISIT_PLAN_MAX = 20;

/**
 * 고른 매장을 방문 순서대로 줄 세운 id 목록. 좌표가 있는 곳은 출발점(내 위치, 없으면 무리 가장자리)에서 가까운 곳부터 잇고,
 * 좌표가 없는 곳은 고른 순서대로 맨 뒤에 붙인다(빠뜨리지 않는다).
 */
export function orderSalesVisitPlan(leads: ReadonlyArray<{ id: string; lat: number; lng: number }>, start?: { lat: number; lng: number }): string[] {
  const unique = Array.from(new Map(leads.map((lead) => [lead.id, lead])).values()).slice(0, SALES_VISIT_PLAN_MAX);
  const located = unique.filter((lead) => isValidKoreanCoordinate(lead.lat, lead.lng));
  const unlocated = unique.filter((lead) => !isValidKoreanCoordinate(lead.lat, lead.lng));
  const origin = start && isValidKoreanCoordinate(start.lat, start.lng) ? start : undefined;
  return [...orderVisits(located, origin).map((stop) => stop.id), ...unlocated.map((lead) => lead.id)];
}
