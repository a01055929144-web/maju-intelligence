export type StorePaymentOrder = {
  id: string;
  submitted_at: string;
  status: string;
  known_total: number;
  has_market_price: boolean;
};

export type StorePaymentDocument = { id: string; source_key: string; document_number: string; total_amount: number; payment_due_date?: string | null };
export type StorePaymentAllocation = { document_id: string; allocated_amount: number };

export function summarizeStorePayments(monthOrders: StorePaymentOrder[], recentOrders: StorePaymentOrder[],
  documents: StorePaymentDocument[], allocations: StorePaymentAllocation[]) {
  const bySource = new Map(documents.map(document => [document.source_key, document]));
  const paidByDocument = new Map<string, number>();
  for (const allocation of allocations) paidByDocument.set(allocation.document_id,
    (paidByDocument.get(allocation.document_id) ?? 0) + Number(allocation.allocated_amount));
  const detail = (order: StorePaymentOrder) => {
    const document = bySource.get(`order:${order.id}`);
    const amount = document ? Number(document.total_amount) : Number(order.known_total);
    const unpaid = document ? Math.max(0, amount - (paidByDocument.get(document.id) ?? 0)) : amount;
    return { orderId: order.id, amount, unpaid, status: document && unpaid === 0 ? "confirmed" as const : "pending" as const,
      documentNumber: document?.document_number ?? null, paymentDueDate: document?.payment_due_date ?? null,
      amountIncomplete: !document && order.has_market_price };
  };
  const current = monthOrders.filter(order => order.status !== "cancelled").map(detail);
  const paymentDueDate = current.filter(order => order.unpaid > 0 && order.paymentDueDate).map(order => order.paymentDueDate!).sort()[0] ?? null;
  return { orderTotal: current.reduce((sum, order) => sum + order.amount, 0),
    unpaidTotal: current.reduce((sum, order) => sum + order.unpaid, 0),
    amountIncomplete: current.some(order => order.amountIncomplete), paymentDueDate,
    orders: recentOrders.filter(order => order.status !== "cancelled").map(detail) };
}
