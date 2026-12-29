import { storeOrderStatusLabel } from "./store-order-status";

/** U8: 고객사 주문 상세의 상태 이력 — 접수됨만이 아니라 확인됨·재확인 요청·현재 상태까지. 별도 상태 로그 표가 없어 있는 기록(변경 이력·현재 상태)에서 만든다. */
export type TimelineInput = {
  status: string; submittedAt: string; updatedAt: string; needsReconfirm?: boolean;
  history?: Array<{ kind: string; at: string; by: string }>;
};
export type TimelineEntry = { label: string; at: string; note?: string };

export function buildStatusTimeline(order: TimelineInput): TimelineEntry[] {
  const entries: TimelineEntry[] = [{ label: "접수됨", at: order.submittedAt }];
  for (const event of order.history ?? []) {
    if (event.kind === "reopened") entries.push({ label: "재확인 요청", at: event.at, note: `확인된 주문에 ${event.by}이(가) 품목을 추가해 접수 대기로 돌아감` });
    else if (event.kind === "customer_added") entries.push({ label: "유통사가 품목 추가", at: event.at, note: event.by });
  }
  if (order.status !== "submitted") entries.push({ label: storeOrderStatusLabel(order.status), at: order.updatedAt });
  else if (order.needsReconfirm) entries.push({ label: "재확인 필요", at: order.updatedAt, note: "추가된 품목을 확인해 주세요" });
  return entries.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
