// 12/21 대표: 매장 주문 화면에서 품목마다 "최근 12/18 · 3박스"처럼 마지막으로 언제 얼마나 주문했는지 보인다.
// 주문판(숫자만 입력하는 빠른 주문)은 ★ → 자주 주문한 품목 → 이름 순으로 줄을 세운다.
// 화면(React)·DB를 모르는 순수 규칙이다.

export type RecentOrderSourceLine = { product_id: string; quantity: number };
export type RecentOrderSource = { status: string; submittedAt: string; lines: RecentOrderSourceLine[] };
export type RecentOrderMark = { submittedAt: string; quantity: number };

/** 취소되지 않은 주문 중 품목별로 가장 최근 주문의 날짜와 수량(같은 주문 안 여러 줄은 합친다). */
export function buildRecentOrderIndex(orders: readonly RecentOrderSource[]): Map<string, RecentOrderMark> {
  const index = new Map<string, RecentOrderMark>();
  for (const order of orders) {
    if (order.status === "cancelled") continue;
    const at = Date.parse(order.submittedAt);
    if (!Number.isFinite(at)) continue;
    const perOrder = new Map<string, number>();
    for (const line of order.lines) perOrder.set(line.product_id, (perOrder.get(line.product_id) ?? 0) + line.quantity);
    perOrder.forEach((quantity, productId) => {
      const previous = index.get(productId);
      if (!previous || at > Date.parse(previous.submittedAt)) index.set(productId, { submittedAt: order.submittedAt, quantity });
    });
  }
  return index;
}

const monthDay = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric" });

/** "최근 12/18 · 3박스" — 날짜는 한국 시간. 수량이 소수면 그대로(최대 셋째 자리). */
export function recentOrderBadgeLabel(mark: RecentOrderMark, unit: string): string {
  const parts = monthDay.formatToParts(new Date(mark.submittedAt));
  const month = parts.find(part => part.type === "month")?.value ?? "";
  const day = parts.find(part => part.type === "day")?.value ?? "";
  const quantity = Number(mark.quantity.toFixed(3));
  return `최근 ${month}/${day} · ${quantity}${unit}`;
}

/** 주문판 줄 순서: ★ 먼저 → 지금까지 주문한 수량이 많은 순 → 이름(가나다). 원래 배열은 바꾸지 않는다. */
export function sortForOrderBoard<T extends { productId: string; name: string }>(
  lines: readonly T[], favorite: (productId: string) => boolean, frequency: (productId: string) => number,
): T[] {
  return [...lines].sort((a, b) =>
    Number(favorite(b.productId)) - Number(favorite(a.productId)) ||
    frequency(b.productId) - frequency(a.productId) ||
    a.name.localeCompare(b.name, "ko-KR"));
}
