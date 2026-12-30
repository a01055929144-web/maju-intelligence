import { nextOrderableDate, type ProductCutoffRule } from "./product-cutoff-label";
import { canOrderForDelivery, type DeliveryPolicy } from "./order-rules";

/** Display guidance only; submission is still validated by the order RPC. */
export function orderCutoffGuidance(day: string, policy: DeliveryPolicy, now: Date) {
  try {
    const open = canOrderForDelivery(day, policy, now);
    const cutoff = new Date(`${day}T00:00:00.000Z`);
    cutoff.setUTCDate(cutoff.getUTCDate() - policy.cutoffDaysBefore);
    const cutoffDay = cutoff.toISOString().slice(0, 10);
    const deadline = Date.parse(`${cutoffDay}T${policy.cutoffTime}:00+09:00`);
    const minutes = Math.max(0, Math.ceil((deadline - now.getTime()) / 60000));
    const remaining = minutes >= 1440 ? `${Math.floor(minutes / 1440)}일 ${Math.floor(minutes % 1440 / 60)}시간`
      : minutes >= 60 ? `${Math.floor(minutes / 60)}시간 ${minutes % 60}분` : `${minutes}분`;
    return { open, minutes, remaining, label: `${cutoffDay} ${policy.cutoffTime} 마감 (한국시간)`,
      message: open ? `${remaining} 남음 · 담기만으로는 주문되지 않습니다.`
        : now.getTime() >= deadline ? "주문 마감이 지났습니다. 다른 배송일을 선택해 주세요."
          : "선택한 날은 배송이 불가능합니다. 다른 배송일을 선택해 주세요." };
  } catch {
    return { open: false, minutes: 0, remaining: "", label: "주문 마감 확인 필요", message: "배송일과 배송 설정을 다시 확인해 주세요." };
  }
}

/** 배송 요일·휴무·회사 마감은 필수이고, 담은 상품의 마감은 그 기한을 앞당길 수만 있다. */
export function nextCartDeliveryDate(
  current: string,
  days: readonly { date: string; ok: boolean }[],
  policy: DeliveryPolicy,
  lines: readonly { productCutoff?: ProductCutoffRule }[],
  nowMs: number,
): string | null {
  const now = new Date(nowMs);
  const available = days.filter(day => day.ok && day.date > current && canOrderForDelivery(day.date, policy, now));
  let next = available.map(day => day.date).sort()[0];
  if (!next) return null;
  for (const { productCutoff } of lines) {
    if (!productCutoff) continue;
    const first = nextOrderableDate(productCutoff, available, nowMs);
    if (!first) return null;
    if (first > next) next = first;
  }
  return next;
}
