import { supabaseRequest } from "../store";

// ERP-19 (12/30): 매입 업로드 → 매입 전표(입고) 자동 확정 → 재고 ↑ · 매입처 미지급 원장.
// DB RPC post_purchase_receipt_documents(service_role 전용, 한 번에 최대 7일, 같은 기간 재호출 = 재반영).
// 기능 플래그 FEATURE_PURCHASE_DOCUMENTS_COMPANY_IDS 기본 비어 있음 = 꺼짐.
export function purchaseDocumentsEnabled(companyId: string) {
  return (process.env.FEATURE_PURCHASE_DOCUMENTS_COMPANY_IDS || "").split(",").some(id => id.trim() === companyId);
}

const DAY = 86_400_000;
const isoDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
const addDays = (value: string, days: number) => new Date(Date.parse(`${value}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** 날짜 목록을 span일 이하 구간으로 묶는다. 같은 구간 안 빈 날짜도 RPC가 함께 맞춘다(멱등). */
export function purchaseDocumentWindows(dates: readonly string[], span = 3): Array<{ from: string; to: string }> {
  const sorted = Array.from(new Set(dates.filter(isoDate))).sort();
  const windows: Array<{ from: string; to: string }> = [];
  for (const date of sorted) {
    const last = windows[windows.length - 1];
    if (last && date <= addDays(last.from, span - 1)) last.to = date;
    else windows.push({ from: date, to: date });
  }
  return windows;
}

/** from~to 전체를 span일씩 나눈다(되채우기용). */
export function purchaseDocumentRangeWindows(from: string, to: string, span = 3) {
  const windows: Array<{ from: string; to: string }> = [];
  if (!isoDate(from) || !isoDate(to) || to < from) return windows;
  for (let start = from; start <= to; start = addDays(start, span)) {
    const end = addDays(start, span - 1);
    windows.push({ from: start, to: end < to ? end : to });
  }
  return windows;
}

type Skipped = { unmapped_supplier: number; tax_unknown: number; locked: number; no_match: number; zero_amount: number };
type Sample = { date: string; supplier: string; lines?: number };
type RpcResult = {
  documents_created: number; documents_cancelled: number; drafts_deleted: number; lines_posted: number;
  inventory_pending_lines: number; skipped: Skipped; samples: Record<keyof Skipped, Sample[]>;
};
export type PurchaseDocumentsSummary = {
  documentsCreated: number; documentsCancelled: number; linesPosted: number; inventoryPendingLines: number;
  skipped: Skipped; samples: Record<keyof Skipped, Sample[]>; failedWindows: Array<{ from: string; to: string }>;
};

const emptySkipped = (): Skipped => ({ unmapped_supplier: 0, tax_unknown: 0, locked: 0, no_match: 0, zero_amount: 0 });

export function mergePurchaseDocumentResults(results: readonly RpcResult[], failedWindows: Array<{ from: string; to: string }> = []): PurchaseDocumentsSummary {
  const skipped = emptySkipped();
  const samples = { unmapped_supplier: [], tax_unknown: [], locked: [], no_match: [], zero_amount: [] } as Record<keyof Skipped, Sample[]>;
  let documentsCreated = 0, documentsCancelled = 0, linesPosted = 0, inventoryPendingLines = 0;
  for (const result of results) {
    documentsCreated += Number(result.documents_created) || 0;
    documentsCancelled += Number(result.documents_cancelled) || 0;
    linesPosted += Number(result.lines_posted) || 0;
    inventoryPendingLines += Number(result.inventory_pending_lines) || 0;
    for (const key of Object.keys(skipped) as Array<keyof Skipped>) {
      skipped[key] += Number(result.skipped?.[key]) || 0;
      for (const sample of result.samples?.[key] || []) if (samples[key].length < 10) samples[key].push(sample);
    }
  }
  return { documentsCreated, documentsCancelled, linesPosted, inventoryPendingLines, skipped, samples, failedWindows };
}

async function postWindow(companyId: string, window: { from: string; to: string }, actor: string) {
  return supabaseRequest<RpcResult>("rpc/post_purchase_receipt_documents", {
    method: "POST", body: JSON.stringify({ p_company: companyId, p_from: window.from, p_to: window.to, p_actor_name: actor })
  });
}

/** 구간마다 차례로 부른다. 3일 구간이 실패하면 하루씩 다시 시도하고, 그래도 실패한 날은 failedWindows로 돌려준다. */
export async function postPurchaseDocuments(companyId: string, windows: ReadonlyArray<{ from: string; to: string }>, actor: string) {
  const results: RpcResult[] = [];
  const failedWindows: Array<{ from: string; to: string }> = [];
  for (const window of windows) {
    try { results.push(await postWindow(companyId, window, actor)); continue; } catch { /* 하루씩 다시 */ }
    for (const day of purchaseDocumentRangeWindows(window.from, window.to, 1)) {
      try { results.push(await postWindow(companyId, day, actor)); } catch { failedWindows.push(day); }
    }
  }
  return mergePurchaseDocumentResults(results, failedWindows);
}

/** 배치에 담긴 입고일(되돌리기 후 재반영용). */
export async function purchaseBatchDates(companyId: string, batchId: string) {
  const rows = await supabaseRequest<Array<{ rows: Array<{ priceDate?: string }> | null }>>(
    `purchase_cost_date_batches_v2?select=rows&company_id=eq.${encodeURIComponent(companyId)}&id=eq.${encodeURIComponent(batchId)}&limit=1`);
  return (rows[0]?.rows || []).map(row => String(row.priceDate || "")).filter(Boolean);
}
