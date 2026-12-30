"use client";

import { useEffect, useState } from "react";
import type { MasterChange, MasterHistoryResult, MasterUpload } from "../lib/product-master-history";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { Notice } from "./ui/notice";
import { CommonDataTable, type CommonTableColumn } from "./common-data-table";

const date = (value: string) => new Date(value).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" });
const columns: CommonTableColumn<MasterChange>[] = [
  { key: "name", label: "상품", mobileTitle: true, wrap: true, searchable: true, value: row => row.name },
  { key: "field", label: "항목", wrap: true, value: row => row.field },
  { key: "before", label: "반영 전", wrap: true, value: row => row.before },
  { key: "after", label: "반영 당시", wrap: true, value: row => row.after },
  { key: "current", label: "현재 기본 구매처", wrap: true, value: row => row.currentSupplier ?? "—" },
];

async function send(companyId: string, action: "history" | "restore", importId?: string, page = 0) {
  const response = await fetch("/api/product-catalog/master", { method: "POST", headers: { "Content-Type": "application/json" },
    cache: "no-store", body: JSON.stringify({ companyId, action, importId, page }) });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.message || "반영 상태를 다시 확인해 주세요.");
  return result;
}

export function ProductMasterHistoryDialog({ companyId, onClose, onRestored }: {
  companyId: string; onClose: () => void; onRestored: (message: string) => void;
}) {
  const [listPage, setListPage] = useState(0);
  const [detail, setDetail] = useState<{ id: string; page: number }>();
  const [data, setData] = useState<MasterHistoryResult>();
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);
  const page = detail?.page ?? listPage;
  const upload = data?.upload;

  useEffect(() => {
    let active = true;
    setData(undefined); setError(""); setConfirming(false);
    send(companyId, "history", detail?.id, page)
      .then(result => { if (active) setData(result); })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : "이력을 조회하지 못했습니다."); });
    return () => { active = false; };
  }, [companyId, detail?.id, page, retry]);

  async function restore(item: MasterUpload) {
    if (!data?.canRestore || saving || !confirming) return;
    setSaving(true); setError("");
    try {
      const result = await send(companyId, "restore", item.id);
      onRestored(`${item.file_name} · 기존 상품 ${result.restoredCodes}개 복원, 새 상품 ${result.deleted}개 삭제, ${result.kept}개 유지`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "반영 상태를 확인해 주세요.");
      setConfirming(false);
      setData(undefined);
    } finally { setSaving(false); }
  }

  function go(next: number) {
    setData(undefined);
    if (detail) setDetail({ id: detail.id, page: next });
    else setListPage(next);
  }
  return <Dialog fullScreenOnMobile size="lg" title="상품 마스터 변경 이력" onClose={() => { if (!saving) onClose(); }}>
    <div className="mt-4 space-y-4 text-sm" aria-busy={saving || (!data && !error)}>
      {detail && !saving && <Button type="button" variant="outline" onClick={() => { setDetail(undefined); setData(undefined); }}>업로드 목록</Button>}
      {error && <Notice kind="error">{error}</Notice>}
      {!data && (error ? <Button type="button" variant="outline" onClick={() => setRetry(value => value + 1)}>이력 다시 조회</Button> : <p role="status">변경 이력을 불러오는 중입니다.</p>)}
      {data?.uploads && <ul className="divide-y">
        {data.uploads.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="min-w-0 flex-1">
            <h3 className="break-all font-bold">{item.file_name}</h3>
            <p>{date(item.created_at)} · {item.actor_name || "작업자 미기록"}</p>
            <p>수정 {item.updated_count.toLocaleString()}개 · 신규 {item.created_count.toLocaleString()}개 · {item.status === "restored" ? "되돌림" : "반영"}</p>
          </div>
          <Button type="button" variant="outline" aria-label={`${item.file_name} 변경 내역`} onClick={() => { setData(undefined); setDetail({ id: item.id, page: 0 }); }}>변경 내역</Button>
        </li>)}
        {!data.uploads.length && <li className="py-4">저장된 업로드가 없습니다.</li>}
      </ul>}
      {upload && <>
        <div>
          <h3 className="break-all font-bold">{upload.file_name}</h3>
          <p>{date(upload.created_at)} · {upload.actor_name || "작업자 미기록"} · 수정 {upload.updated_count}개 · 신규 {upload.created_count}개</p>
          {upload.restored_at && <p>되돌림 완료 · {date(upload.restored_at)}</p>}
        </div>
        <p>상품명과 구매처명은 현재 기준입니다. 구매처 반영값이 기록되지 않은 경우 현재 구매처를 별도로 표시합니다.</p>
        <CommonDataTable<MasterChange> phoneCards columns={columns} rows={data.changes || []} rowKey={row => row.productId + row.field}
          selectable={false} settingsKey="product-master-history" />
      </>}
      {data && !confirming && (page > 0 || data.more) && <div className="flex items-center justify-center gap-3">
        <Button type="button" variant="outline" disabled={!page} onClick={() => go(page - 1)}>이전</Button>
        <span>{page + 1}쪽</span>
        <Button type="button" variant="outline" disabled={!data.more} onClick={() => go(page + 1)}>다음</Button>
      </div>}
      {upload && data.canRestore && (confirming ? <section className="space-y-3 rounded-lg border border-rose-200 p-3" aria-label="되돌리기 확인">
        <p className="break-all font-semibold">{upload.file_name} 전체를 되돌릴까요?</p>
        <p>반영한 코드가 유지된 상품의 코드와 기본 구매처를 이전 값으로 복원합니다. 이때 채운 과세구분은 반영값이 그대로일 때만 지웁니다. 사용하지 않은 신규 숨김 상품은 삭제되고 매입 이력이 있는 상품은 남습니다.</p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={saving} onClick={() => setConfirming(false)}>취소</Button>
          <Button type="button" variant="danger" disabled={saving} onClick={() => void restore(upload)}>{saving ? "되돌리는 중" : "업로드 전체 되돌리기"}</Button>
        </div>
      </section> : <Button type="button" variant="outline" onClick={() => setConfirming(true)}>이 업로드 되돌리기</Button>)}
      {upload?.status === "applied" && !data?.canRestore && <p>가장 최근에 반영한 업로드부터 되돌릴 수 있습니다.</p>}
    </div>
  </Dialog>;
}
