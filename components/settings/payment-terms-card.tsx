"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { ErrorState, LoadingState } from "@/components/ui/state";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import type { PaymentTerm } from "@/lib/partners/payment-terms";

/** 회사 설정 > 결제: 거래처에 고를 결제 조건 목록(추가·이름 변경·숨김). */
export function PaymentTermsCard({ companyId }: { companyId: string }) {
  const [terms, setTerms] = useState<PaymentTerm[] | null>(null);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [added, setAdded] = useState("");
  const [editing, setEditing] = useState<{ id: string; label: string } | null>(null);

  const request = useCallback(async (body?: Record<string, unknown>) => {
    setError(""); setBusy(true);
    try {
      const response = await fetchWithTimeout(body ? "/api/payment-terms" : `/api/payment-terms?companyId=${encodeURIComponent(companyId)}`,
        body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyId, ...body }) } : { cache: "no-store" }, 12000);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "요청을 처리하지 못했습니다.");
      setTerms(payload.terms);
      return true;
    } catch (caught) { setError(caught instanceof Error ? caught.message : "요청을 처리하지 못했습니다."); return false; }
    finally { setBusy(false); }
  }, [companyId]);
  useEffect(() => { void request(); }, [request]);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (added.trim() && await request({ action: "add", label: added })) setAdded("");
  };
  const rename = async (event: FormEvent) => {
    event.preventDefault();
    if (editing?.label.trim() && await request({ action: "update", id: editing.id, label: editing.label })) setEditing(null);
  };

  return <section aria-label="결제 조건" className="space-y-3">
    <div><h3 className="text-base font-semibold text-slate-900">결제 조건</h3>
      <p className="text-sm text-slate-600">새 매장을 확인할 때 고르는 목록입니다. 쓰지 않는 항목은 숨깁니다.</p></div>
    {!terms ? (error ? <ErrorState bare message={error} onRetry={() => void request()} /> : <LoadingState bare label="결제 조건을 불러오는 중입니다..." />) : <>
      <ul className="m-0 list-none divide-y divide-slate-100 rounded-lg border border-slate-200 p-0">
        {terms.map((term) => <li className="flex flex-wrap items-center gap-2 p-2" key={term.id}>
          {editing?.id === term.id ? <form className="flex flex-1 flex-wrap items-center gap-2" onSubmit={rename}>
            <input aria-label={`${term.label} 새 이름`} autoFocus className="maju-input min-w-0 flex-1" maxLength={40} onChange={(event) => setEditing({ id: term.id, label: event.target.value })} value={editing.label} />
            <Button disabled={busy} size="touch" type="submit">저장</Button>
            <Button onClick={() => setEditing(null)} size="touch" type="button" variant="outline">취소</Button>
          </form> : <>
            <span className="mr-auto flex items-center gap-2 text-sm font-semibold">{term.label}{term.hidden ? <StatusBadge tone="neutral">숨김</StatusBadge> : null}</span>
            <Button aria-label={`${term.label} 이름 변경`} disabled={busy} onClick={() => setEditing({ id: term.id, label: term.label })} size="touch" type="button" variant="outline">이름 변경</Button>
            <Button aria-label={`${term.label} ${term.hidden ? "다시 보이기" : "숨기기"}`} disabled={busy} onClick={() => void request({ action: "update", id: term.id, hidden: !term.hidden })} size="touch" type="button" variant="outline">{term.hidden ? "다시 보이기" : "숨기기"}</Button>
          </>}
        </li>)}
      </ul>
      <form className="flex flex-wrap items-center gap-2" onSubmit={add}>
        <input aria-label="새 결제 조건" className="maju-input min-w-0 max-w-xs flex-1" maxLength={40} onChange={(event) => setAdded(event.target.value)} placeholder="예: 15일 결제" value={added} />
        <Button disabled={busy || !added.trim()} size="touch" type="submit">추가</Button>
      </form>
      {error ? <p className="text-sm font-semibold text-rose-700" role="alert">{error}</p> : null}
    </>}
  </section>;
}
