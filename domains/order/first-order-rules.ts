import type { DeliveryPolicy } from "./order-rules";
import type { ProductCutoffRule } from "./product-cutoff-label";

/** R32 FO-1: 첫 주문 화면의 문구·거름 규칙. 값은 모두 회사 주문 설정·단가표에서 온다(여기에 예시 값 없음). */

const won = (value: number) => value.toLocaleString("ko-KR");

/** "23:00" → "밤 11시", "14:30" → "오후 2시 30분". */
export function cutoffClock(time: string) {
  const [hour, minute] = time.split(":").map(Number);
  const part = hour < 12 ? "오전" : hour < 18 ? "오후" : "밤";
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${part} ${h}시${minute ? ` ${minute}분` : ""}`;
}

export function dayWord(day: string, today: string) {
  const diff = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (diff === 0) return "오늘";
  if (diff === 1) return "내일";
  if (diff === 2) return "모레";
  return `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
}

/**
 * 하단 안내 한 줄. 최소 주문 금액이 있고 모자라면 "n원 더 담으면 배송돼요"(막는 설정일 때만),
 * 충족하면 "<배송일> 배송 가능 · <마감일> HH시 마감". 아무것도 담지 않았으면 null.
 */
export function firstOrderFooterNote(input: { subtotal: number; policy: DeliveryPolicy; deliveryDate: string; today: string }) {
  const { subtotal, policy, deliveryDate, today } = input;
  if (subtotal <= 0) return null;
  if (policy.minimumPolicy === "block" && policy.minimumAmount > subtotal)
    return { kind: "short" as const, text: `${won(policy.minimumAmount - subtotal)}원 더 담으면 배송돼요 (최소 ${won(policy.minimumAmount)}원)` };
  if (policy.minimumPolicy === "fee" && policy.minimumAmount > subtotal)
    return { kind: "short" as const, text: `${won(policy.minimumAmount - subtotal)}원 더 담으면 배송비${policy.deliveryFee > 0 ? `(${won(policy.deliveryFee)}원)` : ""}가 없어요` };
  if (!deliveryDate) return null;
  const cutoff = new Date(`${deliveryDate}T00:00:00Z`);
  cutoff.setUTCDate(cutoff.getUTCDate() - policy.cutoffDaysBefore);
  const cutoffDay = cutoff.toISOString().slice(0, 10);
  return { kind: "enough" as const, text: `${dayWord(deliveryDate, today)} 배송 가능 · ${dayWord(cutoffDay, today)} ${cutoffClock(policy.cutoffTime)} 마감` };
}

/** 선주문(하루 이상 전 마감) 상품만 배지 글자를 돌려준다. 예: "선주문 · 전날 14시". */
export function preorderBadge(rule: ProductCutoffRule | undefined) {
  if (!rule || rule.daysBefore < 1) return null;
  const hour = Number(rule.time.slice(0, 2));
  return `선주문 · ${rule.daysBefore === 1 ? "전날" : `${rule.daysBefore}일 전`} ${hour}시`;
}

/** 이름·규격·브랜드 부분 일치(대소문자·앞뒤 공백 무시). 빈 검색어는 전부 통과. */
export function matchesFirstOrderQuery(line: { name: string; spec: string; brand?: string }, query: string) {
  const q = query.trim().toLocaleLowerCase("ko-KR");
  return !q || [line.name, line.spec, line.brand ?? ""].some((value) => value.toLocaleLowerCase("ko-KR").includes(q));
}

/** 매장 홈 마감 안내 한 줄. 예: "오늘 밤 11시까지 주문하면 내일 도착". */
export function cutoffLine(input: { deliveryDate: string; policy: DeliveryPolicy; today: string }) {
  const { deliveryDate, policy, today } = input;
  const cutoff = new Date(`${deliveryDate}T00:00:00Z`);
  cutoff.setUTCDate(cutoff.getUTCDate() - policy.cutoffDaysBefore);
  return `${dayWord(cutoff.toISOString().slice(0, 10), today)} ${cutoffClock(policy.cutoffTime)}까지 주문하면 ${dayWord(deliveryDate, today)} 도착`;
}

/** 첫 주문 체크리스트의 현재 단계. 이미 주문한 적이 있으면 null(체크리스트를 보이지 않는다). */
export function firstOrderStage(input: { hasAddress: boolean; hasOrder: boolean }) {
  return input.hasOrder ? null : input.hasAddress ? "order" as const : "address" as const;
}

/** 받침 있으면 첫째, 없으면 둘째. 예: josa("단가표", "은", "는") → "은". */
export function josa(name: string, withFinal: string, without: string) {
  const code = name.trim().charCodeAt(name.trim().length - 1) - 0xac00;
  return code >= 0 && code % 28 !== 0 ? withFinal : without;
}

/** 서버가 준 배송 가능일 목록에서 기준일 다음으로 가능한 날. 없으면 null. */
export function nextDeliveryDay(days: ReadonlyArray<{ date: string; ok: boolean }> | undefined, after: string) {
  return [...(days ?? [])].filter((day) => day.ok && day.date > after).sort((a, b) => a.date.localeCompare(b.date))[0]?.date ?? null;
}

/** 단가표 기간이 지났는가. 가격 숨김(showPrice=false) 문서는 기간이 남았으면 지난 것이 아니다. YYYY-MM-DD 문자열 비교. */
export function priceListExpired(validUntil: string, today: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(validUntil) && validUntil < today;
}

/** "11월 30일". 날짜가 아니면 빈 문자열. */
export function koreanDay(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${Number(value.slice(5, 7))}월 ${Number(value.slice(8, 10))}일` : "";
}

/** 마감 지남으로 주문이 실패했을 때 카드 문구. 다음 배송일이 있으면 제안한다. */
export function cutoffFailureText(input: { policy: DeliveryPolicy; deliveryDate: string; nextDay: string | null; today: string }) {
  const { policy, deliveryDate, nextDay, today } = input;
  return `마감(${cutoffClock(policy.cutoffTime)})이 지나 ${dayWord(deliveryDate, today)} 배송은 어려워요.${nextDay ? ` ${dayWord(nextDay, today)} 배송으로 보낼까요?` : " 다른 배송일을 골라 주세요."}`;
}
