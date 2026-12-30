export type DriverDaySummaryStop = {
  customer_id: string | null;
  id: string;
  reason_code?: string | null;
  status: string;
  stop_type: "delivery" | "sales";
};

export type DriverDaySummary = { completed: number; failed: number; photos: number; sales: number };

export function summarizeDriverDay(stops: readonly DriverDaySummaryStop[], legacyCompletedCustomerIds: ReadonlySet<string>, photos: number, needsCheckCustomerIds?: ReadonlySet<string>): DriverDaySummary {
  const completedCustomers = new Set(legacyCompletedCustomerIds);
  let failed = 0;
  let sales = 0;
  for (const stop of stops) {
    if (stop.stop_type === "sales") {
      if (stop.status === "completed") sales += 1;
      if (stop.status === "not_delivered") failed += 1;
      continue;
    }
    if (stop.status === "not_delivered") failed += 1;
    if (stop.customer_id && ["completed", "partial", "problem"].includes(stop.status)) completedCustomers.add(stop.customer_id);
  }
  needsCheckCustomerIds?.forEach((id) => completedCustomers.delete(id));
  return { completed: completedCustomers.size, failed, photos: Math.max(0, photos), sales };
}

export const failedStopReasons = [["closed", "문이 닫혀 있음"], ["moved_or_closed", "폐업·이전함"], ["refused", "받지 않음"], ["no_time", "시간이 없어 못 들름"]] as const;

export function countFailedStopsByReason(stops: readonly DriverDaySummaryStop[]) {
  const counts = new Map<string, number>();
  for (const stop of stops) {
    if (stop.status !== "not_delivered") continue;
    const label = failedStopReasons.find(([code]) => code === stop.reason_code)?.[1] ?? "기타·사유 없음";
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return Array.from(counts, ([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
}
