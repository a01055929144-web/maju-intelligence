import { isIsoDate } from "@/domains/shared/kst-date";

export type StorePaymentDueItem = { orderId: string; unpaid: number; paymentDueDate?: string | null };
export type StorePaymentDueSummary = { unpaidTotal: number; amountIncomplete: boolean; paymentDueDate?: string | null; orders: StorePaymentDueItem[] };

export type StorePaymentDueBanner = {
  date: string;
  dayOffset: number;
  label: string;
  tone: "neutral" | "warning" | "overdue";
  unpaidTotal: number;
  amountIncomplete: boolean;
  overdueOrderIds: string[];
};

const utcDay = (value: string) => Date.parse(`${value}T00:00:00.000Z`);

export function storePaymentDueBanner(summary: StorePaymentDueSummary | null | undefined, today: string): StorePaymentDueBanner | null {
  if (!summary || summary.unpaidTotal <= 0 || !isIsoDate(today)) return null;
  const dates = [summary.paymentDueDate, ...summary.orders.filter(order => order.unpaid > 0).map(order => order.paymentDueDate)]
    .filter((value): value is string => typeof value === "string" && isIsoDate(value)).sort();
  const date = dates[0];
  if (!date) return null;
  const dayOffset = Math.round((utcDay(date) - utcDay(today)) / 86_400_000);
  return {
    date,
    dayOffset,
    label: dayOffset < 0 ? `결제일 지남 · D+${Math.abs(dayOffset)}` : dayOffset === 0 ? "결제일 · D-day" : `D-${dayOffset}`,
    tone: dayOffset < 0 ? "overdue" : dayOffset <= 3 ? "warning" : "neutral",
    unpaidTotal: summary.unpaidTotal,
    amountIncomplete: summary.amountIncomplete,
    overdueOrderIds: summary.orders.filter(order => order.unpaid > 0 && order.paymentDueDate && order.paymentDueDate < today).map(order => order.orderId),
  };
}
