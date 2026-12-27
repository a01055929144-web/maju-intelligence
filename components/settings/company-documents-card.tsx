"use client";

import { IconActionButton } from "@/components/ui/icon-action-button";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";

const KINDS = { sales_flyer: "영업 표지", company_intro: "회사소개서", other: "기타 서류" } as const;
type Kind = keyof typeof KINDS;
type Doc = { id: string; kind: Kind; title: string; contentType: string; sizeBytes: number; createdAt: string; url: string; downloadUrl: string };

const size = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(bytes / 1024))}KB`;

/** 회사 정보 › 기본: 회사 자료함. 영업 표지·회사소개서·기타 서류를 올려 두고 열기(인쇄)·내려받기·공유. */
export function CompanyDocumentsCard({ companyId }: { companyId: string }) {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [error, setError] = useState(""), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<Kind>("sales_flyer");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  const { confirm, confirmDialog } = useConfirm();

  const load = useCallback(async (init?: RequestInit) => {
    setError(""); setBusy(true);
    try {
      const response = await fetchWithTimeout(init ? "/api/company-documents" : `/api/company-documents?companyId=${encodeURIComponent(companyId)}`, { cache: "no-store", ...init }, 60000);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "자료함을 불러오지 못했습니다.");
      setDocs(payload.documents); if (payload.canEdit !== undefined) setCanEdit(payload.canEdit);
      return true;
    } catch (caught) { setError(caught instanceof Error ? caught.message : "자료함을 불러오지 못했습니다."); return false; }
    finally { setBusy(false); }
  }, [companyId]);
  useEffect(() => { void load(); }, [load]);

  const upload = async (event: FormEvent) => {
    event.preventDefault();
    if (!file) return;
    const form = new FormData();
    form.set("companyId", companyId); form.set("kind", kind); form.set("title", title.trim() || file.name.replace(/\.[^.]+$/, "")); form.set("file", file);
    if (await load({ method: "POST", body: form })) { setFile(null); setTitle(""); setMessage("자료를 올렸습니다."); }
  };
  const patch = (body: Record<string, unknown>) => load({ method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyId, ...body }) });
  const share = async (doc: Doc) => {
    setMessage("");
    try {
      const blob = await (await fetch(doc.url)).blob();
      const shared = new File([blob], `${doc.title}.${doc.contentType === "application/pdf" ? "pdf" : doc.contentType === "image/png" ? "png" : "jpg"}`, { type: doc.contentType });
      if (navigator.canShare?.({ files: [shared] })) { await navigator.share({ files: [shared], title: doc.title }); return; }
    } catch (caught) { if (caught instanceof DOMException && caught.name === "AbortError") return; }
    window.open(doc.downloadUrl, "_blank", "noopener");
    setMessage("공유를 지원하지 않는 기기라 내려받기로 열었습니다. 받은 파일을 카톡·문자로 보내 주세요.");
  };

  return <section aria-label="회사 자료함" className="space-y-3">
    <div><h3 className="text-base font-semibold text-slate-900">회사 자료함</h3>
      <p className="text-sm text-slate-600">영업 표지·회사소개서·기타 서류를 올려 두면 언제든 열어 인쇄하거나, 휴대폰에서 내려받아 공유할 수 있습니다.</p></div>
    {!docs ? (error ? <ErrorState bare message={error} onRetry={() => void load()} /> : <LoadingState bare label="자료함을 불러오는 중입니다..." />) : <>
      {docs.length ? <ul className="m-0 list-none divide-y divide-slate-100 rounded-lg border border-slate-200 p-0">
        {docs.map((doc) => <li className="flex flex-wrap items-center gap-2 p-3" key={doc.id}>
          {editing?.id === doc.id ? <form className="flex flex-1 flex-wrap items-center gap-2" onSubmit={async (event) => { event.preventDefault(); if (await patch({ id: doc.id, title: editing.title })) setEditing(null); }}>
            <input aria-label={`${doc.title} 새 이름`} autoFocus className="maju-input min-w-0 flex-1" maxLength={60} onChange={(event) => setEditing({ id: doc.id, title: event.target.value })} value={editing.title} />
            <Button disabled={busy} size="touch" type="submit">저장</Button>
            <Button onClick={() => setEditing(null)} size="touch" type="button" variant="outline">취소</Button>
          </form> : <>
            <span className="mr-auto min-w-0">
              <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900"><StatusBadge tone="neutral">{KINDS[doc.kind]}</StatusBadge>{doc.title}</span>
              <span className="text-xs text-slate-500">{doc.contentType === "application/pdf" ? "PDF" : "이미지"} · {size(doc.sizeBytes)} · {doc.createdAt.slice(0, 10)}</span>
            </span>
            <a className={buttonClass({ size: "touch" })} href={doc.url} rel="noreferrer" target="_blank">열기·인쇄</a>
            <a className={buttonClass({ size: "touch", variant: "outline" })} href={doc.downloadUrl}>내려받기</a>
            <Button onClick={() => void share(doc)} size="touch" type="button" variant="outline">공유</Button>
            {canEdit ? <>
              <Button aria-label={`${doc.title} 이름 변경`} disabled={busy} onClick={() => setEditing({ id: doc.id, title: doc.title })} size="touch" type="button" variant="outline">이름 변경</Button>
              <IconActionButton action="delete" disabled={busy} label={`${doc.title} 삭제`} onClick={async () => { if (await confirm({ body: `'${doc.title}'을(를) 자료함에서 지웁니다.`, confirmLabel: "삭제" })) void patch({ id: doc.id, remove: true }); }} />
            </> : null}
          </>}
        </li>)}
      </ul> : <EmptyState bare message="아직 올린 자료가 없습니다." />}
      {canEdit ? <form className="space-y-2 rounded-lg border border-slate-200 p-3" onSubmit={upload}>
        <div className="flex flex-wrap gap-1.5">{(Object.keys(KINDS) as Kind[]).map((value) => <Chip aria-pressed={kind === value} key={value} onClick={() => setKind(value)} selected={kind === value} type="button">{KINDS[value]}</Chip>)}</div>
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label="자료 이름" className="maju-input min-w-0 max-w-xs flex-1" maxLength={60} onChange={(event) => setTitle(event.target.value)} placeholder={`예: ${kind === "company_intro" ? "2026 회사소개서" : kind === "sales_flyer" ? "영업 표지 12월" : "사업자 서류"}`} value={title} />
          <input accept="application/pdf,image/png,image/jpeg" aria-label="자료 파일" className="max-w-full text-sm" onChange={(event) => setFile(event.target.files?.[0] ?? null)} type="file" />
          <Button disabled={busy || !file} size="touch" type="submit">{busy ? "올리는 중" : "올리기"}</Button>
        </div>
        <p className="text-xs text-slate-500">PDF·JPG·PNG, 20MB 이하.</p>
      </form> : null}
      {error ? <p className="text-sm font-semibold text-rose-700" role="alert">{error}</p> : null}
      {message ? <p className="text-sm font-semibold text-slate-800" role="status">{message}</p> : null}
    </>}
    {confirmDialog}
  </section>;
}
