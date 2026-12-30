export type DueSale = {
  id: string;
  document_number: string;
  partner_name_snapshot: string;
  total_amount: number;
  payment_due_date: string | null;
};

export function collectionList(sales: DueSale[], allocations: { document_id: string; allocated_amount: number }[], today: string) {
  const paid = new Map<string, number>();
  for (const row of allocations) {
    paid.set(row.document_id, (paid.get(row.document_id) ?? 0) + Number(row.allocated_amount));
  }
  return sales.flatMap(sale => {
    const balance = Number(sale.total_amount) - (paid.get(sale.id) ?? 0);
    if (!Number.isSafeInteger(balance)) throw new Error("전표 금액을 확인해 주세요.");
    if (balance <= 0) return [];
    return [{ ...sale, balance, overdue: !!sale.payment_due_date && sale.payment_due_date < today }];
  });
}
