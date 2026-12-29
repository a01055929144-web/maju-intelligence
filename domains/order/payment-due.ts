import { PAYMENT_CYCLE_OPTIONS } from "@/domains/organization/company-profile";

export type PaymentDueRule = "7일" | "15일" | "월말";

export const PAYMENT_DUE_RULE_OPTIONS = PAYMENT_CYCLE_OPTIONS.filter(
  (value): value is PaymentDueRule => value === "7일" || value === "15일" || value === "월말",
);

export function paymentDueRule(value: unknown): PaymentDueRule | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "string" && PAYMENT_DUE_RULE_OPTIONS.includes(value as PaymentDueRule))
    return value as PaymentDueRule;
  throw new Error("결제 조건을 확인해 주세요.");
}

export function paymentDueDate(documentDate: string, rule: PaymentDueRule): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(documentDate)) throw new Error("전표 거래일을 확인해 주세요.");
  const [year, month, day] = documentDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.toISOString().slice(0, 10) !== documentDate) throw new Error("전표 거래일을 확인해 주세요.");
  if (rule === "월말") date.setUTCMonth(month, 0);
  else date.setUTCDate(date.getUTCDate() + (rule === "7일" ? 7 : 15));
  return date.toISOString().slice(0, 10);
}
