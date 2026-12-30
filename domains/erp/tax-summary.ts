export type TaxDocument = {
  id: string;
  customer_id: string | null;
  partner_name_snapshot: string;
  document_number: string;
  taxable_supply_amount: number;
  tax_amount: number;
  exempt_supply_amount: number;
  tax_invoice_locked_at: string | null;
};

export function taxMonthRange(month: string) {
  if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("조회 월을 확인해 주세요.");
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5));
  return { from: month + "-01", to: month + "-" + new Date(Date.UTC(year, m, 0)).getUTCDate() };
}

export function summarizeTaxDocuments(documents: TaxDocument[]) {
  const groups = new Map<string, {
    key: string; name: string; locked: boolean; taxable: number; tax: number; exempt: number; numbers: string[];
  }>();
  const seen = new Set<string>();
  for (const doc of documents) {
    if (seen.has(doc.id)) throw new Error("중복 전표가 있습니다. 다시 조회해 주세요.");
    seen.add(doc.id);
    const locked = !!doc.tax_invoice_locked_at;
    const key = JSON.stringify([doc.customer_id, doc.customer_id ? null : doc.id, locked]);
    const group = groups.get(key) ?? { key, name: doc.partner_name_snapshot, locked, taxable: 0, tax: 0, exempt: 0, numbers: [] };
    group.taxable += Number(doc.taxable_supply_amount);
    group.tax += Number(doc.tax_amount);
    group.exempt += Number(doc.exempt_supply_amount);
    if (![group.taxable, group.tax, group.exempt].every(Number.isSafeInteger)) throw new Error("전표 합계 범위를 확인해 주세요.");
    group.numbers.push(doc.document_number);
    groups.set(key, group);
  }
  return Array.from(groups.values()).sort((a, b) => a.name.localeCompare(b.name, "ko"));
}
