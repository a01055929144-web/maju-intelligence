import { partnerLedgerPages } from "./business-documents";

export function receivablesEnabled(companyId?: string | null) {
  return !!companyId && process.env.ERP_RECEIVABLES_ENABLED === "true"
    && companyId === process.env.FEATURE_PROFILE_REFERENCE_COMPANY_ID;
}

type Entry = {
  id: string;
  created_at: string;
  customer_id: string;
  entry_date: string;
  entry_type: string;
  amount: number;
  reverses_entry_id: string | null;
};

export function summarizeReceivables(entries: Entry[], from: string) {
  const reversed = new Set(entries.map(row => row.reverses_entry_id));
  const totals = new Map<string, { id: string; opening: number; balance: number; last: string | null }>();
  for (const row of entries) {
    const id = row.customer_id;
    const item = totals.get(id) ?? { id, opening: 0, balance: 0, last: null };
    item.balance += row.amount;
    if (!Number.isSafeInteger(item.balance)) throw new Error("원장 금액 범위를 확인해 주세요.");
    if (row.entry_date < from) item.opening = item.balance;
    if (row.entry_type === "receipt" && !reversed.has(row.id)) item.last = row.entry_date;
    totals.set(id, item);
  }
  return Array.from(totals.values()).filter(item => item.balance > 0).sort((a, b) => b.balance - a.balance);
}

export async function readReceivables(companyId: string, from: string, to: string) {
  const filter = 'company_id=eq.' + encodeURIComponent(companyId) + '&partner_type=eq.customer&entry_date=lte.' + encodeURIComponent(to);
  const entries: Entry[] = [];
  for await (const page of partnerLedgerPages<Entry>("id,created_at,customer_id,entry_date,entry_type,amount,reverses_entry_id", filter)) {
    entries.push(...page);
  }
  return summarizeReceivables(entries, from);
}
