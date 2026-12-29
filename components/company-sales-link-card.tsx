"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { copyText } from "@/lib/copy-text";
import { SalesLinkSheetPicker } from "@/components/company-document-links";

export function CompanySalesLinkCard({ url, qr, blocked, reviewHref, base = "", companyId = "", slug = "", flyerUrl = "", sheetPicker, previewCompanyId, needsReview = false }: {
  url: string; qr: string; blocked: string | null; reviewHref: string; base?: string; companyId?: string; slug?: string; flyerUrl?: string;
  /** 영업 링크에서 보여 줄 단가표(2026-12-14: 링크 화면의 "기본 단가표"를 영업 링크 카드로 옮김). */
  sheetPicker?: { documents: Array<{ id: string; title: string }>; defaultDocumentId: string | null; defaultPinned: boolean };
  previewCompanyId?: string;
  /** 회사가 승인 대기를 켜 둔 경우만 true(2026-12-14부터 기본은 승인 없이 바로 사용). */
  needsReview?: boolean;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(slug);
  const [saving, setSaving] = useState(false);
  async function saveSlug() {
    setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/company-sales-link", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyId, slug: draft }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(payload.message || "저장하지 못했습니다."); return; }
      setEditing(false); setMessage(payload.slug ? "짧은 링크를 저장했습니다. QR도 새 주소로 바뀌었습니다. 예전 링크도 계속 열립니다." : "짧은 링크를 지웠습니다.");
      router.refresh();
    } finally { setSaving(false); }
  }
  return <Card>
    <CardHeader><CardTitle className="flex flex-wrap items-center gap-2">회사 영업 링크
      <StatusBadge tone={blocked ? "warning" : "success"}>{blocked ? "아직 열리지 않음" : "사용 중"}</StatusBadge></CardTitle></CardHeader>
    <CardContent className="space-y-3">
      {blocked ? <p className="text-sm font-semibold text-amber-800">{blocked}</p> : null}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        {blocked ? null : <img alt="회사 영업 링크 QR 코드" className="h-40 w-40 shrink-0 self-center rounded-md border border-slate-200" src={qr} />}
        <div className="min-w-0 space-y-3">
          <p className="break-all text-sm font-semibold text-slate-900">{url}</p>
          <p className="text-sm text-slate-600">{needsReview ? "새 매장에 이 링크 하나만 전하면 됩니다. 매장이 가입하면 승인 대기로 들어오고, 승인하면서 단가표를 지정합니다." : "새 매장에 이 링크 하나만 전하면 됩니다. 매장이 카카오로 가입하면 승인 없이 바로 이용합니다. 등록해 둔 점주 휴대폰 번호로 가입하면 그 거래처에 자동으로 연결됩니다."}</p>
          {sheetPicker ? <SalesLinkSheetPicker companyId={previewCompanyId} defaultDocumentId={sheetPicker.defaultDocumentId} defaultPinned={sheetPicker.defaultPinned} documents={sheetPicker.documents} onChanged={() => router.refresh()} />
            : <p className="text-sm text-slate-600">링크를 받은 사람은 기본 단가표의 품목과 가격을 볼 수 있습니다.</p>}
          <div className="flex flex-wrap gap-2">
            <Button disabled={Boolean(blocked)} onClick={async () => setMessage(await copyText(url) ? "링크를 복사했습니다." : "복사하지 못했습니다. 주소를 직접 선택해 주세요.")} type="button">링크 복사</Button>
            {blocked ? null : <a className={buttonClass({ variant: "outline" })} download="영업링크-QR.png" href={qr}>QR 저장</a>}
            {flyerUrl ? <a className={buttonClass({ variant: "outline" })} href={flyerUrl} rel="noreferrer" target="_blank">영업 표지 열기·인쇄</a> : null}
            {needsReview ? <Link className={buttonClass({ variant: "outline" })} href={reviewHref}>승인 대기 매장</Link> : null}
          </div>
          {companyId ? editing ? <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => { event.preventDefault(); void saveSlug(); }}>
            <span className="text-sm text-slate-600">{base}/c/</span>
            <input aria-label="짧은 링크 이름" autoFocus className="maju-input w-40" maxLength={20} onChange={(event) => setDraft(event.target.value.toLowerCase())} placeholder="예: js" value={draft} />
            <Button disabled={saving} type="submit">저장</Button>
            <Button disabled={saving} onClick={() => { setEditing(false); setDraft(slug); }} type="button" variant="outline">취소</Button>
            <p className="w-full text-xs text-slate-500">영문 소문자·숫자·-로 2~20자. 비우고 저장하면 긴 링크로 돌아갑니다.</p>
          </form> : <Button onClick={() => setEditing(true)} type="button" variant="outline">{slug ? "짧은 링크 이름 바꾸기" : "짧은 링크 만들기"}</Button> : null}
          {!flyerUrl && companyId ? <p className="text-xs text-slate-500">영업 표지는 회사 정보 › 기본 › 회사 자료함에 “영업 표지”로 올리면 여기서 바로 열어 인쇄할 수 있습니다.</p> : null}
          {message ? <p className="text-sm font-semibold text-slate-800" role="status">{message}</p> : null}
        </div>
      </div>
    </CardContent>
  </Card>;
}
