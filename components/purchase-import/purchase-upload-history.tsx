"use client";

import { useEffect, useState } from "react";
import type { UploadDocuments, UploadList } from "@/lib/pricing/purchase-upload-history";
import type { PurchaseImportRecoveryRow } from "@/domains/pricing/purchase-import-recovery";
import { Button } from "@/components/ui/button";

type Context = {
  companyId: string;
  latestId?: string;
  pending?: readonly PurchaseImportRecoveryRow[];
  restore?: { disabled: boolean; label: string; run: () => void };
};

const timestamp = (value: string) => new Date(value).toLocaleString("ko-KR", {
  timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short",
});

async function read<T>(companyId: string, query: string, listKey: "uploads" | "documents"): Promise<T> {
  const response = await fetch(`/api/price-sheets/costs/date-batches?companyId=${encodeURIComponent(companyId)}&uploads=1&${query}`, { cache: "no-store" });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.enabled) throw new Error(payload?.message || "업로드 기록을 확인하지 못했습니다.");
  // 구버전 날짜 저장 API도 enabled만 true로 응답한다. 기존 이력 전체가 닫히지 않게 목록을 검증한다.
  if (!Array.isArray(payload[listKey])) throw new Error("파일별 이력을 불러오지 못했습니다. 잠시 뒤 다시 조회해 주세요.");
  return payload;
}

export function PurchaseUploadHistory({ companyId, latestId, pending, restore }: Context) {
  const [page, setPage] = useState(0);
  const [list, setList] = useState<UploadList>();
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    setList(undefined); setError("");
    read<UploadList>(companyId, "page=" + page, "uploads")
      .then(data => { if (active) setList(data); })
      .catch(cause => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [companyId, page, reload]);

  return <section aria-label="매입 업로드 이력" className="space-y-3 rounded-lg border p-3 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-bold">매입 업로드 이력</h3>
      <Button type="button" size="sm" variant="outline" onClick={() => setReload(val => val + 1)}>이력 새로고침</Button>
    </div>
    <p>날짜별 저장 묶음 기준입니다. 보류는 같은 파일명의 현재 미저장 줄이며, 재업로드하면 여러 회차가 함께 표시됩니다.</p>
    {error && <div className="flex flex-wrap items-center gap-2">
      <p role="alert">{error}</p>
      {page === 0 && latestId && restore && <Button type="button" variant="outline" disabled={restore.disabled} onClick={restore.run}>{restore.label}</Button>}
    </div>}
    {!list && !error && <p role="status">파일 목록을 불러오는 중입니다.</p>}
    {list && !list.uploads.length && <p>이 페이지에 저장된 파일이 없습니다.</p>}
    <ul className="divide-y">{list?.uploads.map(item => {
      const held = pending?.filter(row => row.sourceFileName === item.source_file_name);
      return <li key={item.id} className="space-y-2 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h4 className="break-all font-semibold">{item.source_file_name}</h4>
            <p>{timestamp(item.created_at)} · {item.status === "restored" ? "되돌림 완료" : item.status === "completed" ? "저장 완료" : "처리 중"}</p>
          </div>
          {item.id === latestId && page === 0 && list.uploads[0].id === item.id && item.status === "completed" && restore &&
            <Button type="button" variant="outline" disabled={restore.disabled} onClick={restore.run}>{restore.label}</Button>}
        </div>
        <p>저장 {item.row_count.toLocaleString()}줄 · 이력만 반영 {item.history_only_product_count.toLocaleString()}품목 · 보류 {held ? held.length.toLocaleString() + "줄" : "조회 불가"}</p>
        {Boolean(held?.length) && <details><summary className="cursor-pointer font-semibold">보류 사유</summary>
          <ul>{held?.map(row => <li key={row.id}>{row.sourceSheetName} · 원본 {row.sourceRowNumber}행 · {row.reasons.join(", ")}</li>)}</ul>
        </details>}
        {item.restored_at ? <p>되돌린 시각 {timestamp(item.restored_at)}</p> : item.status === "completed" && list.documentsEnabled
          ? <UploadDocumentsView companyId={companyId} batchId={item.id} />
          : <p>{list.documentsEnabled ? "전표 확인 대기" : "자동 전표 사용 안 함"}</p>}
      </li>;
    })}</ul>
    {(page > 0 || list?.more) && <div className="flex items-center justify-center gap-3">
      <Button type="button" variant="outline" disabled={!page} onClick={() => setPage(page - 1)}>이전</Button>
      {page + 1}쪽
      <Button type="button" variant="outline" disabled={!list?.more} onClick={() => setPage(page + 1)}>다음</Button>
    </div>}
  </section>;
}

function UploadDocumentsView({ companyId, batchId }: { companyId: string; batchId: string }) {
  const [data, setData] = useState<UploadDocuments>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function lookup() {
    setBusy(true); setError("");
    try { setData(await read<UploadDocuments>(companyId, "batchId=" + encodeURIComponent(batchId), "documents")); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "전표 조회에 실패했습니다."); }
    finally { setBusy(false); }
  }
  return <div className="space-y-1">
    {!data ? <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void lookup()}>{busy ? "조회 중" : "관련 전표 보기"}</Button>
      : <><p>입고일과 매입처명이 같은 확정 매입 전표 {data.documents.length}건 · 여러 파일이 한 전표에 포함될 수 있습니다.</p>
        <ul>{data.documents.map(doc => <li key={doc.id}><a className="inline-block py-2 font-semibold text-teal-800 underline"
          href={`/operations/documents?${new URLSearchParams({ companyId, documentId: doc.id })}`}>{doc.document_date} · {doc.partner_name_snapshot} · {doc.document_number}</a></li>)}</ul></>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
