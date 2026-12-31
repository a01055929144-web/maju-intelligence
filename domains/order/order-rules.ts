import { hasOrderQuantityPrecision } from "./quantity-step";

/** Customer-facing order rules. Dates without a time are always KST calendar dates. */
export type MinimumOrderPolicy = "block" | "fee" | "notice";
export type HolidayRule =
  | { kind: "weekly"; weekday: number }
  | { kind: "fixed"; month: number; day: number }
  | { kind: "date"; date: string };

export type DeliveryPolicy = {
  weekdays: readonly number[];
  cutoffDaysBefore: 0 | 1 | 2;
  cutoffTime: string;
  minimumAmount: number;
  minimumPolicy: MinimumOrderPolicy;
  deliveryFee: number;
  holidays: readonly HolidayRule[];
};

export type OrderLineInput = {
  productId: string;
  quantity: number;
  unitPrice: number | null;
  taxType: "taxable" | "exempt";
  priceIncludesTax?: boolean;
};

export function kstDateTime(now: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return { date: `${part("year")}-${part("month")}-${part("day")}`, time: `${part("hour")}:${part("minute")}` };
}

function parseDay(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("날짜를 확인해 주세요.");
  const result = new Date(`${day}T00:00:00.000Z`);
  if (Number.isNaN(result.getTime()) || result.toISOString().slice(0, 10) !== day)
    throw new Error("날짜를 확인해 주세요.");
  return result;
}

function addDays(day: string, days: number) {
  const date = parseDay(day);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function validateDeliveryPolicy(policy: DeliveryPolicy) {
  if (!policy.weekdays.length || policy.weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6))
    throw new Error("배송 요일을 선택해 주세요.");
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(policy.cutoffTime))
    throw new Error("마감 시각을 확인해 주세요.");
  if (![0, 1, 2].includes(policy.cutoffDaysBefore))
    throw new Error("마감일을 확인해 주세요.");
  validateOrderAmounts(policy);
}

function validateOrderAmounts(policy: DeliveryPolicy) {
  if (![policy.minimumAmount, policy.deliveryFee].every((value) => Number.isSafeInteger(value) && value >= 0 && value <= 1e12))
    throw new Error("최소 주문금액과 배송비를 확인해 주세요.");
  if (!["block", "fee", "notice"].includes(policy.minimumPolicy))
    throw new Error("최소 주문 처리 방식을 확인해 주세요.");
}

export function isHoliday(day: string, rules: readonly HolidayRule[]) {
  const date = parseDay(day);
  return rules.some((rule) =>
    rule.kind === "weekly" ? rule.weekday === date.getUTCDay()
      : rule.kind === "fixed" ? rule.month === date.getUTCMonth() + 1 && rule.day === date.getUTCDate()
        : rule.date === day,
  );
}

export function canOrderForDelivery(day: string, policy: DeliveryPolicy, now = new Date()) {
  validateDeliveryPolicy(policy);
  const date = parseDay(day);
  if (!policy.weekdays.includes(date.getUTCDay()) || isHoliday(day, policy.holidays)) return false;
  const cutoffDay = addDays(day, -policy.cutoffDaysBefore);
  const current = kstDateTime(now);
  return current.date < cutoffDay || (current.date === cutoffDay && current.time < policy.cutoffTime);
}

/** 점주가 고를 수 있는 가장 먼 날(오늘부터). */
export const ORDER_HORIZON_DAYS = 14;
export type DeliveryDayReason = "weekday" | "holiday" | "cutoff" | "range";
export type DeliveryDayState = { ok: true } | { ok: false; reason: DeliveryDayReason };
export const DELIVERY_REASON_LABEL: Record<DeliveryDayReason, string> = { weekday: "배송 없음", holiday: "휴무", cutoff: "마감", range: "14일 밖" };

/** 한 날짜를 배송일로 고를 수 있는지와 못 고르는 이유. 달력(화면)과 주문 제출(서버)이 같은 함수를 쓴다. */
export function deliveryDayState(day: string, policy: DeliveryPolicy, now = new Date(), horizon = ORDER_HORIZON_DAYS): DeliveryDayState {
  const date = parseDay(day);
  const today = kstDateTime(now).date;
  if (day < today) return { ok: false, reason: "cutoff" };
  if (day > addDays(today, horizon)) return { ok: false, reason: "range" };
  if (!policy.weekdays.includes(date.getUTCDay())) return { ok: false, reason: "weekday" };
  if (isHoliday(day, policy.holidays)) return { ok: false, reason: "holiday" };
  return canOrderForDelivery(day, policy, now) ? { ok: true } : { ok: false, reason: "cutoff" };
}

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"];
export const monthDayLabel = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
export const weekdayLabel = (day: string) => WEEKDAY_KO[parseDay(day).getUTCDay()];
function clockLabel(time: string) {
  const [h, m] = time.split(":").map(Number);
  const part = h >= 18 ? "밤" : h >= 12 ? "오후" : "오전";
  return `${part} ${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")}`;
}

/** 매장을 모를 때(공개 단가표 등) 쓰는 마감 규칙 문장. 매장 화면의 배송 안내와 같은 말(전날·밤 11:59)을 쓴다. 12/31. */
export function cutoffRuleLabel(cutoffDaysBefore: number, cutoffTime: string) {
  const day = cutoffDaysBefore === 0 ? "배송 당일" : cutoffDaysBefore === 1 ? "배송 전날" : `배송 ${cutoffDaysBefore}일 전`;
  return `${day} ${clockLabel(cutoffTime)}까지 주문`;
}

/** 실제 주문 가능 범위 안의 배송일·마감을 안내한다. 서버 기준 한국 시간. */
export function deliveryGuide(policy: DeliveryPolicy, now = new Date()) {
  if (!policy.weekdays.length) return { next: null as string | null, text: "배송 요일이 설정되지 않았습니다." };
  const today = kstDateTime(now).date;
  const next = nextDeliveryDate(policy, now);
  if (!next) return { next: null as string | null, text: "지금은 주문할 수 있는 배송일이 없습니다." };
  const offset = Math.round((parseDay(next).getTime() - parseDay(today).getTime()) / 86400000);
  const target = offset === 0 ? "오늘" : offset === 1 ? "내일" : offset === 2 ? "모레" : `${monthDayLabel(next)}(${weekdayLabel(next)})`;
  const cutoffDay = addDays(next, -policy.cutoffDaysBefore);
  const deadline = `${cutoffDay === today ? "" : `${monthDayLabel(cutoffDay)}(${weekdayLabel(cutoffDay)}) `}${clockLabel(policy.cutoffTime)}`;
  return { next, text: `오늘 주문하면 ${target} 배송 (${deadline} 마감)` };
}

export function nextDeliveryDate(policy: DeliveryPolicy, now = new Date()) {
  const today = kstDateTime(now).date;
  for (let offset = 0; offset <= ORDER_HORIZON_DAYS; offset += 1) {
    const day = addDays(today, offset);
    if (canOrderForDelivery(day, policy, now)) return day;
  }
  return null;
}

export function summarizeOrder(lines: readonly OrderLineInput[], policy: DeliveryPolicy) {
  validateDeliveryPolicy(policy);
  if (!lines.length || lines.length > 100) throw new Error("품목은 1~100개를 담아 주세요.");
  let taxableSupply = 0;
  let exemptSupply = 0;
  let tax = 0;
  let marketCount = 0;
  for (const line of lines) {
    if (!hasOrderQuantityPrecision(line.quantity) || line.quantity <= 0 || line.quantity > 100000)
      throw new Error("수량을 확인해 주세요.");
    if (line.unitPrice === null) { marketCount += 1; continue; }
    if (!Number.isSafeInteger(line.unitPrice) || line.unitPrice < 0 || line.unitPrice > 1e12)
      throw new Error("단가를 확인해 주세요.");
    const gross = Math.round(line.quantity * line.unitPrice);
    const supply = line.priceIncludesTax && line.taxType === "taxable"
      ? Math.round(gross / 1.1) : gross;
    if (!Number.isSafeInteger(supply) || !Number.isSafeInteger(gross))
      throw new Error("금액이 너무 큽니다.");
    if (line.taxType === "taxable") {
      taxableSupply += supply;
      tax += line.priceIncludesTax ? gross - supply : Math.round(supply * 0.1);
    } else exemptSupply += supply;
  }
  const knownSubtotal = taxableSupply + exemptSupply + tax;
  if (!Number.isSafeInteger(knownSubtotal)) throw new Error("주문 금액이 너무 큽니다.");
  const belowMinimum = knownSubtotal < policy.minimumAmount;
  const deliveryFee = belowMinimum && policy.minimumPolicy === "fee" ? policy.deliveryFee : 0;
  if (!Number.isSafeInteger(knownSubtotal + deliveryFee))
    throw new Error("주문 금액이 너무 큽니다.");
  return {
    taxableSupply, exemptSupply, tax, knownSubtotal, deliveryFee,
    knownTotal: knownSubtotal + deliveryFee,
    marketCount,
    belowMinimum,
    canSubmit: !belowMinimum || policy.minimumPolicy !== "block" || marketCount > 0,
    totalIsEstimate: marketCount > 0,
  };
}
