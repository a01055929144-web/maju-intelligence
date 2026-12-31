import { MAX_PURCHASE_DATE_BODY_BYTES, validId, type PurchaseDateRow } from "../../domains/pricing/purchase-cost-date";
import { dateRequestDigest } from "./purchase-cost-date-client";

export const MAX_FILE_ROWS = 30_000;
const MAX_BATCH_ROWS = 2_500;
// The server validator accepts up to 5,000 rows per request, and one day can never be split.
const MAX_DAY_ROWS = 5_000;
type Header = { action: "save"; companyId: string; receiptDate: string; fileName: string };
export type HeldPurchaseDay = { date: string; rows: number; reason: "rows" | "bytes" };

export function groupPurchaseDays<T>(rows: T[], dateOf: (line: T) => string) {
  if (!rows.length || rows.length > MAX_FILE_ROWS) throw new Error("한 파일에 1~30,000행까지 저장할 수 있습니다.");
  const days = new Map<string, T[]>();
  for (const row of rows) {
    const day = days.get(dateOf(row)) ?? [];
    day.push(row);
    days.set(dateOf(row), day);
  }
  return days;
}

// AGENTS.md 0-0-6: a day too large to send is held on its own; the other days still save.
export function oversizedPurchaseDays<T>(rows: T[], dateOf: (line: T) => string): HeldPurchaseDay[] {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(dateOf(row), (counts.get(dateOf(row)) ?? 0) + 1);
  return Array.from(counts).filter(([, count]) => count > MAX_DAY_ROWS).sort(([a], [b]) => a.localeCompare(b))
    .map(([date, count]) => ({ date, rows: count, reason: "rows" as const }));
}

export function heldPurchaseDaysNote(held: HeldPurchaseDay[]) {
  if (!held.length) return "";
  return ` ${held.map(day => `${day.date} ${day.rows}행`).join(", ")}은 하루치가 한 번에 보낼 수 있는 크기(5,000행·400만 바이트)를 넘어 저장하지 않고 보류했습니다. 나머지 날짜는 저장했습니다. 보류한 날짜는 불필요한 열을 줄이거나 담당자에게 문의해 주세요.`;
}

// Never split a day: the RPC replaces all receipts in its date range.
export function planPurchaseDates<T extends { priceDate: string }>(rows: T[], header: Header) {
  const days = groupPurchaseDays(rows, row => row.priceDate);
  const encoder = new TextEncoder();
  const overhead = encoder.encode(JSON.stringify({ ...header, rows: [], batchId: "00000000-0000-4000-8000-000000000000" })).length;
  const batches: T[][] = [];
  const held: HeldPurchaseDay[] = [];
  let batch: T[] = [];
  let bytes = overhead;
  for (const date of Array.from(days.keys()).sort()) {
    const day = days.get(date)!;
    if (day.length > MAX_DAY_ROWS) { held.push({ date, rows: day.length, reason: "rows" }); continue; }
    // Each day's JSON loses its two brackets. Between days we add one comma.
    const size = encoder.encode(JSON.stringify(day)).length - 2;
    if (overhead + size > MAX_PURCHASE_DATE_BODY_BYTES) { held.push({ date, rows: day.length, reason: "bytes" }); continue; }
    if (batch.length && (batch.length + day.length > MAX_BATCH_ROWS || bytes + size + 1 > MAX_PURCHASE_DATE_BODY_BYTES)) {
      batches.push(batch);
      batch = [];
      bytes = overhead;
    }
    bytes += size + Number(batch.length > 0);
    batch.push(...day);
  }
  if (batch.length) batches.push(batch);
  return { batches, held };
}

export function splitPurchaseDates<T extends { priceDate: string }>(rows: T[], header: Header) {
  return planPurchaseDates(rows, header).batches;
}

// Keep only hashes and batch IDs. Never persist the source rows or prices.
export async function purchaseSavePlan(header: Header, rows: PurchaseDateRow[], sourceDigest: string) {
  const { batches, held } = planPurchaseDates(rows, header);
  if (!batches.length) throw new Error(`저장할 수 있는 날짜가 없습니다.${heldPurchaseDaysNote(held)}`);
  const digests = await Promise.all(batches.map(chunk => dateRequestDigest({ ...header, rows: chunk })));
  const key = `maju:purchase-date-progress:${header.companyId}:${sourceDigest}`;
  const signature = await dateRequestDigest(digests);
  const saved = localStorage.getItem(key);
  const completed: string[] = [];
  let pendingId: string | undefined;
  if (saved) {
    let value: { signature?: unknown; ids?: unknown; pendingId?: unknown } | null = null;
    try { value = JSON.parse(saved); } catch { value = null; }
    const usable = value && value.signature === signature && Array.isArray(value.ids) && value.ids.length <= batches.length
      && value.ids.every((id: unknown) => validId(id))
      && (value.pendingId === undefined || (validId(value.pendingId) && value.ids.length < batches.length));
    if (usable) {
      completed.push(...(value!.ids as string[]));
      pendingId = value!.pendingId as string | undefined;
    } else {
      // 12/31: 입력이나 가격 선택이 바뀐 낡은 진행 기록은 버리고 처음부터 저장한다.
      // 같은 날짜의 매입은 서버가 새 묶음으로 바꿔 넣으므로 중복 저장되지 않는다.
      localStorage.removeItem(key);
    }
  }
  return {
    batches, digests, completed, held,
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
