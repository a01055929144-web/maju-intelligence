export type PurchaseTaxRow = {
  id: string;
  supplier_id: string;
  partner_name_snapshot: string;
  document_type: "purchase" | "purchase_return";
  taxable_supply_amount: number;
  tax_amount: number;
  exempt_supply_amount: number;
};

export function purchaseTaxTotals(rows: PurchaseTaxRow[]) {
  const totals = new Map<string, { id: string; name: string; supply: number; tax: number; exempt: number; count: number }>();
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row.supplier_id || seen.has(row.id)) throw new Error("매입처 또는 중복 전표를 확인해 주세요.");
    seen.add(row.id);
    const item = totals.get(row.supplier_id) ?? {
      id: row.supplier_id, name: row.partner_name_snapshot, supply: 0, tax: 0, exempt: 0, count: 0,
    };
    const sign = row.document_type === "purchase_return" ? -1 : 1;
    item.supply += sign * Number(row.taxable_supply_amount);
    item.tax += sign * Number(row.tax_amount);
    item.exempt += sign * Number(row.exempt_supply_amount);
    if (![item.supply, item.tax, item.exempt, item.supply + item.tax].every(Number.isSafeInteger)) {
      throw new Error("전표 금액 범위를 확인해 주세요.");
    }
    item.count++;
    totals.set(row.supplier_id, item);
  }
  return Array.from(totals.values()).sort((a, b) => a.name.localeCompare(b.name, "ko"));
}
