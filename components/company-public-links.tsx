"use client";

import { useCallback, useEffect, useState } from "react";
import { CommonDataTable, type CommonTableColumn } from "@/components/common-data-table";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { useConfirm } from "@/components/ui/confirm-dialog";

// CX-140: 고객사 공개 링크 표(고객사 화면·마주 관리자 화면 공용). 문서당 1개, 조회수·마지막 열람·만료일 표시.
export type CompanyLink = { id: string; documentId: string; title: string; publicUrl: string; expiresAt: string; viewCount: number;
  firstViewedAt: string | null; lastViewedAt: string | null; isDefault: boolean; duplicateCount: number };
export type CompanyLinkOverview = { defaultDocumentId: string | null; defaultPinned: boolean; documents: Array<{ id: string; title: string }>; links: CompanyLink[] };

const day = (value: string | null) => value ? new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "아직 없음";
const absolute = (url: string) => (typeof window === "undefined" || /^https?:/.test(url) ? url : `${window.location.origin}${url}`);

async function call(companyId: string | undefined, body: Record<string, unknown>) {
  const response = await fetch("/api/company-links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, ...(companyId ? { companyId } : {}) }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : "처리하지 못했습니다.");
  return data;
}

export function CompanyLinksTable({ companyId, overview, onChanged, compact = false }: { companyId?: string; overview: CompanyLinkOverview; onChanged: () => void; compact?: boolean }) {
  const { confirm, confirmDialog } = useConfirm();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [pick, setPick] = useState(overview.defaultDocumentId ?? "");
  const run = async (body: Record<string, unknown>, ok: string, confirmText?: string) => {
    if (confirmText && !(await confirm({ body: confirmText, confirmLabel: "끊기" }))) return;
    setBusy(true); setMessage("");
    try { await call(companyId, body); setMessage(ok); onChanged(); } catch (error) { setMessage(error instanceof Error ? error.message : "처리하지 못했습니다."); } finally { setBusy(false); }
  };
  const defaultHasLink = overview.links.some(l => l.isDefault);
  const columns: CommonTableColumn<CompanyLink>[] = [
    { key: "title", label: "단가표", value: (l) => l.title, sortable: true, searchable: true, render: (l) => <div className="font-semibold text-slate-900">{l.title}{l.isDefault ? <StatusBadge className="ml-2" tone="active">기본</StatusBadge> : null}
      {l.duplicateCount > 1 ? <p className="text-xs font-semibold text-amber-700">같은 단가표에 링크가 {l.duplicateCount}개 있습니다. 새로 만들 때는 1개만 허용됩니다.</p> : null}</div> },
    { key: "url", label: "링크", value: (l) => absolute(l.publicUrl), wrap: true, render: (l) => <span><a className="break-all text-xs font-semibold text-teal-700 underline-offset-2 hover:underline" href={l.publicUrl} rel="noreferrer" target="_blank">{absolute(l.publicUrl)}</a>
      <Button className="ml-2 text-xs text-slate-600" size="inline" variant="link" onClick={() => navigator.clipboard?.writeText(absolute(l.publicUrl)).then(() => setMessage("링크를 복사했습니다."), () => setMessage("복사하지 못했습니다."))} type="button">복사</Button></span> },
    { key: "views", label: "조회수", value: (l) => l.viewCount, align: "right", sortable: true, render: (l) => <span className="tabular-nums">{l.viewCount.toLocaleString("ko-KR")}</span> },
    { key: "lastViewed", label: "마지막 열람", value: (l) => l.lastViewedAt ?? "", sortable: true, render: (l) => <span className="text-xs">{day(l.lastViewedAt)}</span> },
    { key: "expires", label: "만료일", value: (l) => l.expiresAt, sortable: true, render: (l) => <span className="text-xs">{day(l.expiresAt)}</span> },
    { key: "actions", label: "관리", value: () => "", exportable: false, render: (l) => l.duplicateCount > 1 ? <Button className="text-xs text-rose-700" size="inline" variant="link" disabled={busy} onClick={() => run({ action: "revoke", linkId: l.id }, "링크를 끊었습니다.", "이 링크를 끊으면 이미 퍼진 이 주소는 열리지 않습니다. 계속할까요?")} type="button">끊기</Button> : null }
  ];
  return <div className="space-y-3">{confirmDialog}
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-xs font-bold text-slate-600">기본 단가표
        <select className="h-11 min-w-48 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900" value={pick} onChange={e => setPick(e.target.value)} disabled={busy || !overview.documents.length}>
          {!overview.documents.length ? <option value="">게시한 단가표가 없습니다</option> : null}
          {overview.documents.map(d => <option key={d.id} value={d.id}>{d.title}</option>)}
        </select></label>
      <Button disabled={busy || !pick} onClick={() => run({ action: "set-default", documentId: pick }, "기본 단가표를 지정했습니다.")} type="button">기본 단가표 지정</Button>
      {!defaultHasLink ? <Button disabled={busy || !overview.documents.length} onClick={() => run({ action: "ensure" }, "기본 단가표 링크를 만들었습니다.")} type="button" variant="outline">링크 만들기</Button> : null}
    </div>
    {!overview.defaultPinned && overview.documents.length ? <p className="text-xs font-semibold text-slate-500">지정하지 않아 가장 최근 게시한 단가표를 기본으로 씁니다.</p> : null}
    {message ? <p role="status" className="text-sm font-bold text-slate-800">{message}</p> : null}
    {overview.links.length ? <div className={compact ? "" : "rounded-lg border border-slate-200 bg-white"}>
      <CommonDataTable phoneCards="compact" columns={columns} emptyMessage="아직 공개 링크가 없습니다." filename="단가표-링크.csv" rowKey={(l) => l.id} rows={overview.links} selectable={false} settingsKey="company-public-links" />
    </div> : <p className="rounded-lg border border-dashed border-slate-300 bg-white p-4 text-sm font-semibold text-slate-600">아직 공개 링크가 없습니다. 기본 단가표를 지정하고 [링크 만들기]를 누르세요.</p>}
  </div>;
}

/** 고객사 화면: 열 때 기본 단가표 링크가 없으면 한 번 자동으로 만든다(이미 있으면 그대로 1개). */
export function CompanyPublicLinks({ companyId }: { companyId?: string }) {
  const [overview, setOverview] = useState<CompanyLinkOverview | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async (auto: boolean) => {
    try {
      const query = companyId ? `?companyId=${encodeURIComponent(companyId)}` : "";
      const read = async () => { const r = await fetch(`/api/company-links${query}`); const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.message || "링크를 불러오지 못했습니다."); return d as CompanyLinkOverview; };
      let data = await read();
      if (auto && data.defaultDocumentId && !data.links.some(l => l.isDefault)) { await call(companyId, { action: "ensure" }).catch(() => null); data = await read(); }
      setOverview(data); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "링크를 불러오지 못했습니다."); }
  }, [companyId]);
  useEffect(() => { void load(true); }, [load]);
  if (error) return <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm font-bold text-rose-800">{error}</p>;
  if (!overview) return <p className="text-sm font-semibold text-slate-500">링크를 불러오는 중…</p>;
  return <section className="space-y-3" aria-label="고객사 단가표 링크">
    <h2 className="text-base font-black text-slate-950">단가표 링크</h2>
    <CompanyLinksTable companyId={companyId} overview={overview} onChanged={() => void load(false)} />
  </section>;
}
