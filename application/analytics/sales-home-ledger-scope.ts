export type SalesHomeLedgerRow = {
  id: string;
  leadId: string;
  actionType: string;
  createdAt: string;
  followUpAt?: string;
  memo?: string;
};

export const SALES_HOME_LEDGER_FIELDS = "id,lead_id,action_type,memo,follow_up_at,created_at";

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const kstDate = new Intl.DateTimeFormat("sv-SE", {
  day: "2-digit",
  month: "2-digit",
  timeZone: "Asia/Seoul",
  year: "numeric"
});

export function salesHomeLedgerCutoff(now: Date) {
  const [year, month, day] = kstDate.format(now).split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day - 89) - KST_OFFSET_MS).toISOString();
}

export function salesHomeLedgerFilters(now: Date) {
  return [
    `&created_at=gte.${encodeURIComponent(salesHomeLedgerCutoff(now))}`,
    "&follow_up_at=not.is.null",
    `&memo=like.${encodeURIComponent("*[리마인드:*")}`
  ] as const;
}

function normalizeFollowUp(row: SalesHomeLedgerRow) {
  const reminder = row.memo?.match(/\[리마인드:\s*(\d{4}-\d{2}-\d{2})\]/)?.[1];
  return row.followUpAt || (reminder ? `${reminder}T09:00:00+09:00` : undefined);
}

export function mergeSalesHomeLedgerRows<Row extends SalesHomeLedgerRow>(
  recentRows: Row[],
  scheduledRows: Row[],
  now = new Date()
) {
  const cutoff = Date.parse(salesHomeLedgerCutoff(now));
  const rows = new Map<string, Row>();
  for (const row of [...recentRows, ...scheduledRows]) {
    const followUpAt = normalizeFollowUp(row);
    if (Date.parse(row.createdAt) < cutoff && !followUpAt) continue;
    if (!rows.has(row.id)) rows.set(row.id, { ...row, followUpAt });
  }
  return Array.from(rows.values()).sort((left, right) =>
    Date.parse(right.createdAt) - Date.parse(left.createdAt) || left.id.localeCompare(right.id));
}
