"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";

export function StoreOrderReceiptAction({ companyId, storeAccountId, orderId, documentId, revision }: { companyId: string; storeAccountId: string; orderId: string; documentId: string; revision: number }) {
  const router = useRouter();
  const [disputing, setDisputing] = useState(false);
  const [memo, setMemo] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(status: "confirmed" | "disputed") {
    if (busy || (status === "disputed" && (!memo.trim() || !photo))) return;
    setBusy(true); setMessage("");
    const input = { companyId, storeAccountId, orderId, documentId, revision, status, memo };
    const form = new FormData();
    Object.entries(input).forEach(([key, value]) => form.set(key, String(value)));
    if (photo) form.set("photo", photo);
    const response = await fetchWithTimeout("/api/store/order-receipts", status === "disputed"
      ? { method: "POST", body: form }
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) }, 30000).catch(() => null);
    const payload = await response?.json().catch(() => null) as { message?: string } | null;
    setBusy(false);
    if (!response?.ok) { setMessage(payload?.message || "수령 확인을 저장하지 못했습니다."); return; }
    router.refresh();
  }
  return <div className="mt-3 space-y-2 rounded-lg bg-slate-50 p-3">
    <div className="grid grid-cols-2 gap-2">
      <button className="min-h-11 rounded-lg bg-teal-700 px-3 text-sm font-bold text-white disabled:opacity-50" disabled={busy} onClick={() => void submit("confirmed")} type="button">수량 맞음</button>
      <button className="min-h-11 rounded-lg border bg-white px-3 text-sm font-bold disabled:opacity-50" disabled={busy} onClick={() => setDisputing(value => !value)} type="button">수량 다름</button>
    </div>
    {disputing ? <div className="space-y-2">
      <label className="block text-sm font-medium">수량 차이 사진<input accept="image/*" aria-label="수량 차이 사진" capture="environment" className="mt-1 min-h-11 w-full rounded-lg border bg-white p-2" disabled={busy} onChange={event => setPhoto(event.target.files?.[0] || null)} type="file" /></label>
      {photo ? <p className="text-sm text-slate-600">선택됨 · {photo.name}</p> : null}
      <textarea aria-label="수량 차이 내용" className="min-h-24 w-full rounded-lg border p-3 text-sm" maxLength={500} onChange={event => setMemo(event.target.value)} placeholder="어떤 품목이 몇 개 다른지 적어 주세요." value={memo} />
      <button className="min-h-11 w-full rounded-lg border border-rose-300 bg-white px-3 text-sm font-bold text-rose-700 disabled:opacity-50" disabled={busy || !memo.trim() || !photo} onClick={() => void submit("disputed")} type="button">사진과 메모 보내기</button>
    </div> : null}
    {message ? <p aria-live="polite" className="text-sm font-semibold text-rose-700">{message}</p> : null}
  </div>;
}
