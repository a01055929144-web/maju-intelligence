// 지도 정류장 완료 판정: 그날 그 거래처에 주문이 있으면 주문이 배송 완료일 때만 "완료", 메모만 있으면 "확인 필요".
// 주문이 없는 거래처(영업 방문 등)는 지금처럼 배송 메모만으로 완료. 취소된 주문은 없는 것으로 본다.
export type StopCompletionState = "complete" | "needs_check";

export function stopCompletionState(orders: ReadonlyArray<{ status: string }> | undefined): StopCompletionState {
  const live = (orders || []).filter((order) => order.status !== "cancelled");
  if (!live.length) return "complete";
  return live.every((order) => order.status === "delivered") ? "complete" : "needs_check";
}

export function markNeedsCheck<T extends { customerId: string }>(events: T[], ordersByCustomer: ReadonlyMap<string, ReadonlyArray<{ status: string }>> | null) {
  return events.map((event) => (!ordersByCustomer || stopCompletionState(ordersByCustomer.get(event.customerId)) === "needs_check" ? { ...event, orderPending: true as const } : event));
}
