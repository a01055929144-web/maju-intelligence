import { MAX_PURCHASE_DATE_BODY_BYTES, validId, type PurchaseDateRow } from "../../domains/pricing/purchase-cost-date";
import { dateRequestDigest } from "./purchase-cost-date-client";

export const MAX_FILE_ROWS = 30_000;
const MAX_BATCH_ROWS = 2_500;
type Header = { action: "save"; companyId: string; receiptDate: string; fileName: string };

export function groupPurchaseDays<T>(rows: T[], dateOf: (line: T) => string) {
  if (!rows.length || rows.length > MAX_FILE_ROWS) throw new Error("한 파일에 1~30,000행까지 저장할 수 있습니다.");
  const days = new Map<string, T[]>();
  for (const row of rows) {
    const day = days.get(dateOf(row)) ?? [];
    day.push(row);
    if (day.length > MAX_BATCH_ROWS) throw new Error(`${dateOf(row)} 거래는 같은 날짜는 나눌 수 없어 하루 최대 2,500행까지 저장할 수 있습니다.`);
    days.set(dateOf(row), day);
  }
  return days;
}

// Never split a day: the RPC replaces all receipts in its date range.
export function splitPurchaseDates<T extends { priceDate: string }>(rows: T[], header: Header) {
  const days = groupPurchaseDays(rows, row => row.priceDate);
  const encoder = new TextEncoder();
  const overhead = encoder.encode(JSON.stringify({ ...header, rows: [], batchId: "00000000-0000-4000-8000-000000000000" })).length;
  const batches: T[][] = [];
  let batch: T[] = [];
  let bytes = overhead;
  for (const date of Array.from(days.keys()).sort()) {
    const day = days.get(date)!;
    // Each day's JSON loses its two brackets. Between days we add one comma.
    const size = encoder.encode(JSON.stringify(day)).length - 2;
    if (overhead + size > MAX_PURCHASE_DATE_BODY_BYTES) throw new Error(`${date} 하루치가 400만 바이트를 초과합니다. 불필요한 열을 줄여 주세요.`);
    if (batch.length + day.length > MAX_BATCH_ROWS || bytes + size + Number(batch.length > 0) > MAX_PURCHASE_DATE_BODY_BYTES) {
      batches.push(batch);
      batch = [];
      bytes = overhead;
    }
    bytes += size + Number(batch.length > 0);
    batch.push(...day);
  }
  batches.push(batch);
  return batches;
}

// Keep only hashes and batch IDs. Never persist the source rows or prices.
export async function purchaseSavePlan(header: Header, rows: PurchaseDateRow[], sourceDigest: string) {
  const batches = splitPurchaseDates(rows, header);
  const digests = await Promise.all(batches.map(chunk => dateRequestDigest({ ...header, rows: chunk })));
  const key = `maju:purchase-date-progress:${header.companyId}:${sourceDigest}`;
  const signature = await dateRequestDigest(digests);
  const saved = localStorage.getItem(key);
  const completed: string[] = [];
  let pendingId: string | undefined;
  if (saved) {
    const value = JSON.parse(saved);
    if (value.signature !== signature || !Array.isArray(value.ids) || value.ids.length > batches.length
      || value.ids.some((id: unknown) => !validId(id))
      || (value.pendingId !== undefined && (!validId(value.pendingId) || value.ids.length === batches.length))) {
      throw new Error("이 파일에 저장한 묶음이 있습니다. 처음 저장할 때와 같은 입력과 가격 선택으로 다시 시도해 주세요.");
    }
    completed.push(...value.ids);
    pendingId = value.pendingId;
  }
  return {
    batches, digests, completed,
    get pendingId() { return pendingId; },
    begin(id: string) {
      if (batches.length > 1) {
        localStorage.setItem(key, JSON.stringify({ signature, ids: completed, pendingId: id }));
        pendingId = id;
      }
    },
    confirm(id: string) {
      if (batches.length > 1) localStorage.setItem(key, JSON.stringify({ signature, ids: [...completed, id] }));
      completed.push(id);
      pendingId = undefined;
    },
    finish() { if (batches.length > 1) localStorage.removeItem(key); },
  };
}
