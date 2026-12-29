"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";

export type PriceSheetTarget = { customerId: string; documentId: string; storeName: string; title: string };

/** 새 매출처 확인이 끝난 뒤: 확인 창 → 단가표 지정. 지정이 실패해도 매출처 확인은 그대로 두고 다시 지정할 수 있다. */
export function PriceSheetAssign({ companyId, target }: { companyId: string; target: PriceSheetTarget }) {
  const [asking, setAsking] = useState(true), [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const assign = async () => {
    setAsking(false); setBusy(true); setResult(null);
    try {
      const response = await fetchWithTimeout("/api/customers/price-sheet", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId: companyId || undefined, customerId: target.customerId, documentId: target.documentId }) }, 12000);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message);
      setResult({ ok: true, text: `${target.storeName}에 '${target.title}'을(를) 지정했어요.` });
    } catch (caught) {
      setResult({ ok: false, text: `확인은 됐어요. 단가표 지정은 실패했어요.${caught instanceof Error && caught.message ? ` ${caught.message}` : ""}` });
    } finally { setBusy(false); }
  };

  return <>
    {asking && <ConfirmDialog confirmLabel="지정" message="지정하면 이 매장에 보이는 가격이 바로 바뀝니다" onCancel={() => setAsking(false)} onConfirm={() => void assign()} title={`${target.storeName} · ${target.title}`} tone="default" />}
    {busy && <p className="text-sm text-slate-600" role="status">단가표를 지정하는 중입니다...</p>}
    {result?.ok && <p className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-800" role="status">{result.text}</p>}
    {!asking && !busy && !result?.ok && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
      <p className="text-sm font-semibold text-amber-900" role="alert">{result?.text || `${target.storeName}에 단가표를 아직 지정하지 않았어요.`}</p>
      <Button onClick={() => setAsking(true)} size="touch" type="button" variant="outline">다시 지정</Button>
    </div>}
  </>;
}
