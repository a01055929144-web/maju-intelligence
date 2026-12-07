"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

type Company = { id: string; name: string };
type Order = { id: string; storeName: string; deliveryDate: string; status: string; total: number; lineCount: number };
type Result = { orderId: string; ok: boolean; message?: string };

export function AdminTestOrderDelete({ companies }: { companies: Company[] }) {
  const [companyId, setCompanyId] = useState("");
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [results, setResults] = useState<Result[]>([]);

  async function load(id: string) {
    setCompanyId(id); setOrders(null); setSelected([]); setMessage(""); setResults([]);
    if (!id) return;
    const response = await fetch(`/api/admin/test-orders?companyId=${id}`);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { setMessage(data.message || "주문 목록을 불러오지 못했습니다."); return; }
    setOrders(data.orders);
  }

  async function remove() {
    setPending(true); setMessage("");
    try {
      const response = await fetch("/api/admin/test-orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ companyId, orderIds: selected, reason }) });
      const data = await response.json().catch(() => ({}));
      if (data.results) setResults(data.results);
      if (!data.results || response.status === 503) setMessage(data.message || "삭제하지 못했습니다.");
      setConfirming(false); setReason("");
      if (response.status !== 503) { await load(companyId); setResults(data.results || []); }
    } finally { setPending(false); }
  }

  const chosen = (orders || []).filter((order) => selected.includes(order.id));
  const total = chosen.reduce((sum, order) => sum + order.total, 0);
  const failed = results.filter((row) => !row.ok);

  return <div className="space-y-3">
    <label className="block text-sm font-black">회사
      <select className="mt-1 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm sm:w-80" value={companyId} onChange={(event) => void load(event.target.value)}>
        <option value="">회사를 선택하세요</option>
        {companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
      </select>
    </label>
    {message ? <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm font-bold text-rose-800">{message}</p> : null}
    {results.length ? <p role="status" className="rounded-lg border border-slate-200 bg-white p-3 text-sm font-bold">
      {results.length - failed.length}건 삭제{failed.length ? `, ${failed.length}건 실패: ${Array.from(new Set(failed.map((row) => row.message))).join(" / ")}` : ""}</p> : null}
    {orders && !orders.length ? <p className="text-sm font-bold text-slate-600">이 회사에 주문이 없습니다.</p> : null}
    {orders?.length ? <>
      <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
        {orders.map((order) => <li key={order.id}><label className="flex min-h-11 items-center gap-3 px-3 py-2 text-sm">
          <input type="checkbox" checked={selected.includes(order.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, order.id] : current.filter((id) => id !== order.id))} />
          <span className="min-w-0 flex-1"><strong>{order.storeName}</strong> · 배송 {order.deliveryDate} · {order.status} · {order.lineCount}품목 · {order.total.toLocaleString("ko-KR")}원 <span className="text-xs text-slate-500">#{order.id.slice(0, 8)}</span></span>
        </label></li>)}
      </ul>
      <button className="min-h-11 rounded-lg bg-rose-700 px-4 text-sm font-black text-white disabled:opacity-40" disabled={!selected.length || selected.length > 20} onClick={() => setConfirming(true)} type="button">테스트 주문 삭제 ({selected.length}건)</button>
    </> : null}
    {confirming ? <div role="dialog" aria-modal="true" aria-label="테스트 주문 삭제 확인" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-full w-full max-w-lg space-y-3 overflow-auto rounded-lg bg-white p-4">
        <h2 className="text-lg font-black">아래 주문을 지울까요?</h2>
        <ul className="space-y-1 text-sm">{chosen.map((order) => <li key={order.id}>#{order.id.slice(0, 8)} · {order.storeName} · 배송 {order.deliveryDate} · {order.total.toLocaleString("ko-KR")}원 · {order.lineCount}품목</li>)}</ul>
        <p className="text-sm font-bold">합계 {total.toLocaleString("ko-KR")}원 · {chosen.length}건</p>
        <label className="block text-sm font-black">사유 (필수)
          <textarea className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm" maxLength={300} rows={2} value={reason} onChange={(event) => setReason(event.target.value)} />
        </label>
        <p className="rounded-lg bg-rose-50 p-2 text-sm font-black text-rose-800">되돌릴 수 없습니다. 주문과 품목·이력·알림·초안 전표가 함께 지워집니다.</p>
        <div className="flex justify-end gap-2">
          <Button className="font-black" variant="outline" disabled={pending} onClick={() => setConfirming(false)} type="button">취소</Button>
          <button className="min-h-11 rounded-lg bg-rose-700 px-4 text-sm font-black text-white disabled:opacity-40" disabled={pending || reason.trim().length < 2} onClick={() => void remove()} type="button">{pending ? "지우는 중…" : "지우기"}</button>
        </div>
      </div>
    </div> : null}
  </div>;
}
