import { useState } from "react";
import type { PurchaseDocumentsSummary } from "@/lib/pricing/purchase-documents";
import { validDate } from "@/domains/pricing/purchase-cost-date";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";

export type DocumentOutcome = {
  from?: string;
  to?: string;
  summary?: PurchaseDocumentsSummary | { error: true };
};

const reasons = {
  unmapped_supplier: "매입처 미등록",
  tax_unknown: "과세 불명",
  no_match: "연결 없음",
  locked: "잠김",
  zero_amount: "금액 0원"
} as const;

export function documentCounts(results: DocumentOutcome[]) {
  const counts = {
    confirmedBatches: 0, created: 0, cancelled: 0, posted: 0, pending: 0,
    skipped: { unmapped_supplier: 0, tax_unknown: 0, no_match: 0, locked: 0, zero_amount: 0 },
    failed: [] as Array<{ from?: string; to?: string }>
  };
  for (const { from, to, summary } of results) {
    if (!summary || "error" in summary) {
      counts.failed.push({ from, to });
      continue;
    }
    counts.confirmedBatches++;
    counts.created += summary.documentsCreated;
    counts.cancelled += summary.documentsCancelled;
    counts.posted += Math.max(0, summary.linesPosted - summary.inventoryPendingLines);
    counts.pending += summary.inventoryPendingLines;
    for (const key of Object.keys(reasons) as Array<keyof typeof reasons>) counts.skipped[key] += summary.skipped[key];
    counts.failed.push(...summary.failedWindows);
  }
  return counts;
}

export function validDocumentRange(from: string, to: string) {
  return validDate(from) && validDate(to) && from <= to && Date.parse(to) - Date.parse(from) <= 30 * 86400000;
}

export function PurchaseDocumentResult({ companyId, results, onResult, busy, setBusy }: {
  companyId: string;
  results: DocumentOutcome[];
  onResult: (result: DocumentOutcome) => void;
  busy: boolean;
  setBusy: (value: boolean) => void;
}) {
  const { confirm, confirmDialog } = useConfirm();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState("");
  const counts = documentCounts(results);
  const issues = (Object.keys(reasons) as Array<keyof typeof reasons>).filter(key => counts.skipped[key]);
  const valid = validDocumentRange(from, to);

  async function repost() {
    if (busy || !valid || !await confirm({
      title: "매입 전표 다시 반영",
      body: `${from} ~ ${to} 회사 전체 매입 이력으로 해당 기간의 전표와 재고를 다시 계산합니다. 계속할까요?`,
      confirmLabel: "다시 반영", tone: "default"
    })) return;
    setBusy(true);
    setPosting(true);
    setError("");
    try {
      const response = await fetch("/api/price-sheets/costs/date-batches", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId, action: "post-documents", from, to })
      });
      const result = await response.json();
      if (!response.ok || !result.purchaseDocuments || result.purchaseDocuments.error) {
        throw new Error(result.message || "매입 전표 반영 결과를 확인하지 못했습니다.");
      }
      onResult({ from, to, summary: result.purchaseDocuments });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "매입 전표 반영 결과를 확인하지 못했습니다.");
    } finally {
      setPosting(false);
      setBusy(false);
    }
  }

  return <section className="maju-section-card min-w-0 space-y-2 p-3" aria-label="매입 전표">
    {confirmDialog}
    {results.length > 0 && <div role="status" className="space-y-1">
      {results[0].from && <p className="text-sm">{results[0].from} ~ {results[results.length - 1].to} · {results.length}묶음</p>}
      {counts.confirmedBatches > 0 && (!counts.failed.length || counts.created > 0 || counts.posted > 0)
        ? <p className="font-bold">매입 전표 {counts.created}건 확정 · 재고 반영 {counts.posted}줄</p>
        : <p>매입 전표 반영 결과를 확인해 주세요.</p>}
      {counts.cancelled > 0 && <p>기존 전표 {counts.cancelled}건 취소</p>}
      {counts.pending > 0 && <p>재고 반영 대기 {counts.pending}줄</p>}
      {issues.length > 0 && <p>확인 필요 · {issues.map(key => `${reasons[key]} ${counts.skipped[key]}건`).join(" · ")}</p>}
      {counts.failed.map(({ from, to }, index) => <p key={index}>확인 필요 · {from && to ? `${from} ~ ${to}` : "복구한 기간"} 전표 반영을 확인하지 못했습니다. 기간을 다시 반영해 주세요.</p>)}
    </div>}
    <details>
      <summary className="min-h-[44px] cursor-pointer py-2 font-semibold">매입 전표 기간 다시 반영</summary>
      <div className="flex flex-wrap items-end gap-2">
        <label>시작일<input className="maju-input block min-h-[44px] max-w-full" type="date" disabled={busy} value={from} onChange={e => setFrom(e.target.value)} /></label>
        <label>종료일<input className="maju-input block min-h-[44px] max-w-full" type="date" disabled={busy} value={to} onChange={e => setTo(e.target.value)} /></label>
        <Button type="button" variant="outline" disabled={busy || !valid} onClick={() => void repost()}>{posting ? "반영 중…" : "기간 다시 반영"}</Button>
      </div>
      <p className="text-sm">시작일부터 종료일까지 최대 31일을 선택하세요.</p>
      {error && <p role="alert">{error}</p>}
    </details>
  </section>;
}
