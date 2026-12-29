// 12/27 CC-F7: 반응 숫자(넣고 옴 → 문의 → 카카오 가입 → 첫 주문) 화면용 순수 계산. 집계 자체는 application/analytics/drop-funnel.ts.
export type FunnelCounts = { dropped: number; inquiries: number; signups: number; firstOrders: number };
export type StaffDay = FunnelCounts & { staffId: string | null; routeDate: string };
export type StaffRow = FunnelCounts & { staffId: string; staffName: string; days: number };

/** 직원별로 기간 합계. 넣고 옴이 많은 순, 같으면 첫 주문이 많은 순. 직원 미상은 "이름 없음". */
export function staffFunnelRows(byStaffDate: readonly StaffDay[], names: Readonly<Record<string, string>>): StaffRow[] {
  const rows = new Map<string, StaffRow>();
  const dates = new Map<string, Set<string>>();
  for (const item of byStaffDate) {
    const key = item.staffId || "";
    const row = rows.get(key) ?? { days: 0, dropped: 0, firstOrders: 0, inquiries: 0, signups: 0, staffId: key, staffName: (key && names[key]) || "이름 없음" };
    row.dropped += item.dropped; row.inquiries += item.inquiries; row.signups += item.signups; row.firstOrders += item.firstOrders;
    rows.set(key, row);
    if (item.dropped > 0) {
      const set = dates.get(key) ?? new Set<string>();
      set.add(item.routeDate);
      dates.set(key, set);
    }
  }
  return Array.from(rows.values()).map((row) => ({ ...row, days: dates.get(row.staffId)?.size ?? 0 }))
    .sort((a, b) => b.dropped - a.dropped || b.firstOrders - a.firstOrders || a.staffName.localeCompare(b.staffName, "ko"));
}

/** 앞 단계 대비 비율(%). 앞 단계가 0이면 null. */
export function stepRate(value: number, previous: number) {
  return previous > 0 ? Math.round((value / previous) * 100) : null;
}

/** 성과 기간(끝은 포함 안 함) → 반응 집계 기간(KST 날짜, 끝 포함). 92일을 넘으면 끝에서 92일. */
export function funnelPeriod(from: Date, toExclusive: Date, kstDate: (value: Date) => string) {
  const end = new Date(toExclusive.getTime() - 1);
  const start = new Date(Math.max(from.getTime(), end.getTime() - 91 * 86400000));
  return { from: kstDate(start), to: kstDate(end) };
}
