"use client";

import { useCallback, useEffect, useState } from "react";
import { CommonDataTable, type CommonTableColumn } from "@/components/common-data-table";
import { Button, buttonClass } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { copyText } from "@/lib/copy-text";

// 2026-12-14 링크 정리: 링크는 ① 회사 영업 링크 1개 ② 단가표·견적서마다 1개. 이 표는 ②를 문서마다 한 줄로 보여 준다.
export type CompanyDocumentLinkItem = {
  documentId: string; kind: "sheet" | "quote"; title: string; isDefault: boolean;
  link: { id: string; publicUrl: string; expiresAt: string; viewCount: number; lastViewedAt: string | null } | null;
  duplicateCount: number;
};
export type CompanyCatalogLinkItem = {
  templateId: string; name: string; hidePrices: boolean; storeCount: number;
  document: { documentId: string; title: string } | null; otherDocuments: number;
  link: CompanyDocumentLinkItem["link"];
};
type Board = { defaultDocumentId: string | null; defaultPinned: boolean; documents: Array<{ id: string; title: string }>; items: CompanyDocumentLinkItem[]; catalogs?: CompanyCatalogLinkItem[] };

const day = (value: string | null) => value ? new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium" }).format(new Date(value)) : "—";
const absolute = (url: string) => (typeof window === "undefined" || /^https?:/.test(url) ? url : `${window.location.origin}${url}`);

async function post(companyId: string | undefined, body: Record<string, unknown>) {
  const response = await fetch("/api/company-links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, ...(companyId ? { companyId } : {}) }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : "처리하지 못했습니다.");
  return data;
}

/** 영업 링크에서 보여 줄 단가표 고르기(회사 영업 링크 카드 안, 영업 링크가 꺼진 회사는 이 표 위). */
export function SalesLinkSheetPicker({ companyId, documents, defaultDocumentId, defaultPinned, onChanged }: {
  companyId?: string; documents: Array<{ id: string; title: string }>; defaultDocumentId: string | null; defaultPinned: boolean; onChanged?: () => void;
}) {
  const [pick, setPick] = useState(defaultDocumentId ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => { setPick(defaultDocumentId ?? ""); }, [defaultDocumentId]);
  if (!documents.length) return <p className="text-sm text-slate-600">게시한 단가표가 없습니다. 단가표를 게시하면 영업 링크에서 그 품목·가격을 보여 줍니다.</p>;
  return <div className="space-y-1">
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-sm font-semibold text-slate-700">영업 링크에서 보여 줄 단가표
        <select className="h-11 min-w-48 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 sm:h-10" disabled={busy} onChange={(event) => setPick(event.target.value)} value={pick}>
          {documents.map((document) => <option key={document.id} value={document.id}>{document.title}</option>)}
        </select>
      </label>
      <Button disabled={busy || !pick || (pick === defaultDocumentId && defaultPinned)} onClick={async () => {
        setBusy(true); setMessage("");
        try { await post(companyId, { action: "set-default", documentId: pick }); setMessage("영업 링크에서 보여 줄 단가표를 바꿨습니다."); onChanged?.(); }
        catch (error) { setMessage(error instanceof Error ? error.message : "처리하지 못했습니다."); }
        finally { setBusy(false); }
      }} type="button" variant="outline">{pick === defaultDocumentId && defaultPinned ? "지정됨" : "지정"}</Button>
    </div>
    {documents.length === 1 ? <p className="text-xs text-slate-500">게시한 단가표가 하나라 이 단가표가 보입니다. 다른 단가표를 게시하면 여기서 바꿀 수 있습니다.</p> : null}
    {!defaultPinned ? <p className="text-xs text-slate-500">지정하지 않아 가장 최근 게시한 단가표를 보여 줍니다.</p> : null}
    {message ? <p className="text-sm font-semibold text-slate-800" role="status">{message}</p> : null}
  </div>;
}

export function CompanyDocumentLinks({ companyId, showSheetPicker = false }: { companyId?: string; showSheetPicker?: boolean }) {
  const { confirm, confirmDialog } = useConfirm();
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    try {
      const query = new URLSearchParams({ view: "documents", ...(companyId ? { companyId } : {}) });
      const response = await fetch(`/api/company-links?${query}`, { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "링크를 불러오지 못했습니다.");
      setBoard(data as Board); setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "링크를 불러오지 못했습니다."); }
  }, [companyId]);
  useEffect(() => { void load(); }, [load]);

  async function run(id: string, body: Record<string, unknown>, ok: string) {
    setBusyId(id); setMessage("");
    try { await post(companyId, body); setMessage(ok); await load(); }
    catch (cause) { setMessage(cause instanceof Error ? cause.message : "처리하지 못했습니다."); }
    finally { setBusyId(""); }
  }

  if (error) return <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm font-bold text-rose-800" role="alert">{error}</p>;
  if (!board) return <p className="text-sm font-semibold text-slate-500">링크를 불러오는 중…</p>;

  const columns: CommonTableColumn<CompanyDocumentLinkItem>[] = [
    { key: "kind", label: "종류", value: (item) => item.kind === "quote" ? "견적서" : "단가표", sortable: true,
      render: (item) => <StatusBadge tone="neutral">{item.kind === "quote" ? "견적서" : "단가표"}</StatusBadge> },
    { key: "title", label: "문서", value: (item) => item.title, sortable: true, searchable: true,
      render: (item) => <div className="font-semibold text-slate-900">{item.title}{item.isDefault ? <StatusBadge className="ml-2" tone="active">영업 링크</StatusBadge> : null}
        {item.duplicateCount > 1 ? <p className="text-xs font-semibold text-amber-700">이 문서에 링크가 {item.duplicateCount}개 있습니다. 맨 아래 것만 쓰고 나머지는 끊어 주세요.</p> : null}</div> },
    { key: "views", label: "조회", value: (item) => item.link?.viewCount ?? -1, align: "right", sortable: true,
      render: (item) => item.link ? <span className="tabular-nums">{item.link.viewCount.toLocaleString("ko-KR")}</span> : <span className="text-slate-400">—</span> },
    { key: "lastViewed", label: "마지막 열람", value: (item) => item.link?.lastViewedAt ?? "", sortable: true, render: (item) => <span className="text-xs">{day(item.link?.lastViewedAt ?? null)}</span> },
    { key: "expires", label: "만료일", value: (item) => item.link?.expiresAt ?? "", sortable: true, render: (item) => <span className="text-xs">{day(item.link?.expiresAt ?? null)}</span> },
    { key: "actions", label: "동작", value: () => "", exportable: false, render: (item) => item.link ? linkActions(item.documentId, item.title, item.link) : <Button disabled={busyId === item.documentId} onClick={() => void run(item.documentId, { action: "ensure", documentId: item.documentId }, `“${item.title}” 링크를 만들었습니다.`)} size="sm" type="button">링크 만들기</Button> }
  ];

  const linkActions = (key: string, title: string, link: NonNullable<CompanyDocumentLinkItem["link"]>) => <div className="flex flex-wrap gap-1.5">
    <Button onClick={async () => setMessage(await copyText(absolute(link.publicUrl)) ? `“${title}” 링크를 복사했습니다.` : "복사하지 못했습니다.")} size="sm" type="button" variant="outline">복사</Button>
    <a className={buttonClass({ size: "sm", variant: "outline" })} href={link.publicUrl} rel="noreferrer" target="_blank">열기</a>
    <Button disabled={busyId === key} onClick={async () => {
      if (!(await confirm({ body: `“${title}” 링크를 끊으면 이 링크를 받은 사람은 더 이상 열 수 없습니다. 끊을까요?`, confirmLabel: "끊기" }))) return;
      await run(key, { action: "revoke", linkId: link.id }, "링크를 끊었습니다.");
    }} size="sm" type="button" variant="ghost">끊기</Button>
  </div>;

  const catalogColumns: CommonTableColumn<CompanyCatalogLinkItem>[] = [
    { key: "name", label: "카탈로그", value: (item) => item.name, sortable: true, searchable: true, render: (item) => <span className="font-semibold text-slate-900">{item.name}</span> },
    { key: "price", label: "단가", value: (item) => (item.hidePrices ? "숨김" : "보임"), sortable: true,
      render: (item) => <StatusBadge tone="neutral">{item.hidePrices ? "단가 숨김" : "단가 보임"}</StatusBadge> },
    { key: "stores", label: "연결 매장", value: (item) => item.storeCount, align: "right", sortable: true, render: (item) => <span className="tabular-nums">{item.storeCount.toLocaleString("ko-KR")}곳</span> },
    { key: "document", label: "보여 줄 단가표", value: (item) => item.document?.title ?? "", sortable: true,
      render: (item) => item.document ? <span className="text-sm">{item.document.title}{item.otherDocuments ? <span className="ml-1 text-xs text-slate-500">(최근 것, 그 밖에 {item.otherDocuments}개)</span> : null}</span>
        : <span className="text-sm text-slate-500">이 카탈로그로 게시한 단가표 없음</span> },
    { key: "actions", label: "동작", value: () => "", exportable: false, render: (item) => item.link ? linkActions(item.templateId, item.name, item.link)
      : item.document ? <Button disabled={busyId === item.templateId} onClick={() => void run(item.templateId, { action: "ensure", documentId: item.document!.documentId }, `“${item.name}” 카탈로그 링크를 만들었습니다.`)} size="sm" type="button">링크 만들기</Button>
      : <a className={buttonClass({ size: "sm", variant: "outline" })} href="/revenue/pricing/documents">단가표 만들기</a> }
  ];

  return <section aria-label="단가표·견적서 링크" className="space-y-3">{confirmDialog}
    {board.catalogs?.length ? <div className="space-y-2" aria-label="카탈로그 링크">
      <div>
        <h2 className="text-base font-black text-slate-950">카탈로그 링크</h2>
        <p className="text-sm text-slate-600">카탈로그마다 링크 1개. 프랜차이즈·체인·여러 매장 점주, 이미 거래 중인 매장에 보냅니다. 이 링크로 카카오 가입하면 그 카탈로그가 정해지고, 등록해 둔 점주 휴대폰 번호로 가입하면 그 거래처에 연결됩니다.</p>
        <p className="text-xs text-slate-500">링크는 그 카탈로그로 게시한 최신 단가표를 보여 줍니다. 단가표가 없으면 단가표를 만들 때 가격 기준에서 이 카탈로그를 고르세요.</p>
      </div>
      <div className="rounded-lg border border-slate-200 bg-white">
        <CommonDataTable phoneCards="compact" columns={catalogColumns} emptyMessage="카탈로그가 없습니다." filename="카탈로그-링크.csv" rowKey={(item) => item.templateId} rows={board.catalogs} selectable={false} settingsKey="company-catalog-links" />
      </div>
    </div> : null}
    <div>
      <h2 className="text-base font-black text-slate-950">단가표·견적서 링크</h2>
      <p className="text-sm text-slate-600">게시한 단가표·견적서마다 링크 1개. 받은 사람은 항상 가장 최근 게시본을 봅니다.</p>
    </div>
    {showSheetPicker ? <SalesLinkSheetPicker companyId={companyId} defaultDocumentId={board.defaultDocumentId} defaultPinned={board.defaultPinned} documents={board.documents} onChanged={() => void load()} /> : null}
    {message ? <p className="text-sm font-bold text-slate-800" role="status">{message}</p> : null}
    <div className="rounded-lg border border-slate-200 bg-white">
      <CommonDataTable phoneCards="compact" columns={columns} emptyMessage="게시한 단가표·견적서가 없습니다." filename="단가표-견적서-링크.csv" rowKey={(item) => item.documentId} rows={board.items} selectable={false} settingsKey="company-document-links" />
    </div>
  </section>;
}
