import { paymentDueDate, type PaymentDueRule } from "@/domains/order/payment-due";

type DueRow = { orderId: string; unpaid: number; paymentDueDate: string | null };
type SubmittedOrder = { id: string; submitted_at: string };

export function storePaymentDueFallback<T extends DueRow>(rows: T[], orders: SubmittedOrder[], rule: PaymentDueRule) {
  const byId = new Map(orders.map(order => [order.id, order]));
  const withFallback = rows.map(row => ({ ...row, paymentDueDate: row.paymentDueDate ?? (byId.get(row.orderId)
    ? paymentDueDate(new Date(byId.get(row.orderId)!.submitted_at).toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" }), rule)
    : null) }));
  return { rows: withFallback, paymentDueDate: withFallback.filter(row => row.unpaid > 0 && row.paymentDueDate)
    .map(row => row.paymentDueDate!).sort()[0] ?? null };
}
