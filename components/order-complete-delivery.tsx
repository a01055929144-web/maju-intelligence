"use client";

import { useRef, useState } from "react";
import { Button } from "./ui/button";

const kstInput = (date: Date) => new Date(date.getTime() + 9 * 3600_000).toISOString().slice(0, 16);   // datetime-local 값(KST)

/** N2: 시스템 밖(전화·직접)으로 배송된 확인된 주문을 고객사가 직접 배송 완료 처리한다. 사유·완료 시각 필수, 되돌릴 수 없음을 알린다. */
export function OrderCompleteDelivery({ companyId, orderId, revision, onDone }: { companyId: string; orderId: string; revision: number; onDone: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [at, setAt] = useState(() => kstInput(new Date()));
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const keyRef = useRef<string | null>(null);   // 같은 입력 재시도는 같은 멱등 키

  async function submit() {
    if (reason.trim().length < 2) { setMessage("사유를 2자 이상 입력해 주세요."); return; }
    keyRef.current ??= crypto.randomUUID();
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/orders", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "complete_delivery", companyId, orderId, revision, reason: reason.trim(), completedAt: new Date(`${at}:00+09:00`).toISOString(), idempotencyKey: keyRef.current }) });
      const result = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) { setMessage(result.message || "배송 완료 처리를 하지 못했습니다."); return; }
      keyRef.current = null;
      onDone("배송 완료로 처리했습니다. 상태 이력과 감사 기록에 남았습니다.");
    } catch {
      setMessage("결과를 불러오지 못했습니다. 같은 내용으로 다시 누르면 중복 없이 처리됩니다.");
    } finally { setBusy(false); }
  }

  if (!open) return <Button className="min-h-11" onClick={() => setOpen(true)} variant="outline">배송 완료 처리</Button>;
  return <section aria-label="배송 완료 처리" className="w-full space-y-2 rounded-lg border bg-white p-3">
    <p className="font-bold">배송 완료 처리 <span className="font-normal text-slate-600">· 전화·직접 배송처럼 시스템 밖에서 이미 배송한 주문용입니다. 처리하면 되돌릴 수 없습니다.</span></p>
    <label className="block">사유(필수)<textarea className="maju-input mt-1 w-full" maxLength={300} onChange={(event) => { setReason(event.target.value); keyRef.current = null; }} value={reason} /></label>
    <label className="block">실제 배송 시각<input className="maju-input mt-1 block h-11" max={kstInput(new Date())} onChange={(event) => { setAt(event.target.value); keyRef.current = null; }} type="datetime-local" value={at} /></label>
    {message ? <p className="rounded-lg bg-amber-50 p-2 text-amber-900" role="alert">{message}</p> : null}
    <div className="flex gap-2"><Button disabled={busy} onClick={() => void submit()}>{busy ? "처리 중…" : "배송 완료로 처리"}</Button><Button onClick={() => setOpen(false)} variant="outline">닫기</Button></div>
  </section>;
}
