// 상품별 주문 마감(선주문) 문구. 0일 전(당일 마감)은 예전 문구 그대로, 1일 이상은 "선주문 · 배송 전날 14:00 마감" 배지.
export type ProductCutoffRule = { daysBefore: number; time: string };

export function productCutoffText(rule: ProductCutoffRule) {
  if (rule.daysBefore <= 0) return `이 상품 ${rule.daysBefore}일 전 ${rule.time} 마감`;
  return rule.daysBefore === 1 ? `선주문 · 배송 전날 ${rule.time} 마감` : `선주문 · 배송 ${rule.daysBefore}일 전 ${rule.time} 마감`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** 이 상품 마감이 아직 안 지난 가장 빠른 배송 가능일(YYYY-MM-DD). 없으면 null. days 는 서버가 준 배송 가능 여부 목록. */
export function nextOrderableDate(rule: ProductCutoffRule, days: ReadonlyArray<{ date: string; ok: boolean }>, nowMs: number): string | null {
  const sorted = [...days].filter((day) => day.ok).sort((a, b) => a.date.localeCompare(b.date));
  for (const day of sorted) {
    const cutoffAt = Date.parse(`${day.date}T${rule.time}:00+09:00`) - rule.daysBefore * DAY_MS;
    if (Number.isFinite(cutoffAt) && cutoffAt > nowMs) return day.date;
  }
  return null;
}
