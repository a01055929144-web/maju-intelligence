"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "./ui/button";
import { SearchInput } from "./ui/search-input";
import { QuantityStepButton } from "./ui/quantity-step-button";
import { stepOrderQuantity } from "@/domains/order/quantity-step";

type Product = { id: string; name: string; spec: string; unit: string };
type Picked = Product & { quantity: string };

/** CX-157b: 마감 뒤에도 유통사가 접수된 주문에 품목을 직접 추가한다. 마감·멱등·잠김 판정은 서버가 하고 여기서는 안내만 보여준다. */
export function OrderAddLines({ companyId, orderId, revision, onAdded }: { companyId: string; orderId: string; revision: number; onAdded: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Product[] | null>(null);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [stepper, setStepper] = useState(false);
  const keyRef = useRef<string | null>(null);   // 같은 내용 재시도는 같은 키, 내용을 바꾸면 새 키
  useEffect(() => {
    setStepper(false);
    const controller = new AbortController();
    void fetch("/api/customer/order-quantity-controls", { cache: "no-store", signal: controller.signal })
      .then(async response => { if (response.ok) { const body = await response.json(); if (!controller.signal.aborted) setStepper(body.enabled === true); } })
      .catch(() => { /* Optional controls stay OFF; the original direct input remains available. */ });
    return () => controller.abort();
  }, [companyId]);

  const change = (next: Picked[]) => { keyRef.current = null; setPicked(next); };
  const step = (id: string, direction: -1 | 1) => {
    if (busy) return;
    setPicked(current => current.flatMap(item => {
      if (item.id !== id) return [item];
      const next = stepOrderQuantity(item.quantity, direction);
      if (next === null || (next !== 0 && next === Number(item.quantity))) return [item];
      keyRef.current = null;
      return next === 0 ? [] : [{ ...item, quantity: String(next) }];
    }));
  };
  async function search() {
    setMessage("");
    const response = await fetch(`/api/orders?${new URLSearchParams({ action: "products", companyId, q: query.trim() })}`, { cache: "no-store" });
    const result = await response.json().catch(() => ({})) as { items?: Product[]; message?: string };
    if (!response.ok) { setFound(null); setMessage(result.message || "품목을 찾지 못했습니다."); return; }
    setFound(result.items ?? []);
  }
  async function submit() {
    const lines = picked.map((item) => ({ productId: item.id, quantity: Number(item.quantity) }));
    if (!lines.length || lines.some((line) => !(line.quantity > 0))) { setMessage("추가할 품목과 수량(0보다 큰 수)을 입력해 주세요."); return; }
    keyRef.current ??= crypto.randomUUID();
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/orders", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add_lines", companyId, orderId, revision, idempotencyKey: keyRef.current, lines }) });
      const result = await response.json().catch(() => ({})) as { message?: string; result?: { reopened?: boolean } };
      if (!response.ok) { setMessage(result.message || "품목을 추가하지 못했습니다."); return; }
      keyRef.current = null;
      onAdded(result.result?.reopened ? "품목을 추가했습니다. 확인했던 주문이라 접수 대기로 돌아갔으니 다시 확인해 주세요." : "품목을 추가했습니다.");
    } catch {
      setMessage("추가 결과를 불러오지 못했습니다. 같은 내용으로 다시 누르면 중복 없이 처리됩니다.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) return <Button className="min-h-11" onClick={() => setOpen(true)} variant="outline">품목 추가</Button>;
  return <section aria-label="품목 추가" className="w-full space-y-2 rounded-lg border p-3">
    <p className="font-bold">품목 추가 <span className="font-normal text-slate-600">· 마감 뒤에도 추가할 수 있고, 새 품목은 지금 단가로 담깁니다. 이미 담긴 품목의 단가는 그대로입니다.</span></p>
    <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void search(); }} role="search">
      <div className="min-w-0 flex-1"><SearchInput aria-label="추가할 품목 검색" className="max-sm:!h-11 max-sm:w-full" inputProps={{ maxLength: 50, role: "textbox" }} onChange={setQuery} placeholder="품목 이름 두 글자 이상" value={query} /></div>
      <Button className="min-h-11" type="submit" variant="outline">찾기</Button>
    </form>
    {found?.length === 0 ? <p className="text-slate-600">판매 중인 품목이 없습니다.</p> : null}
    {found?.length ? <ul className="divide-y rounded border bg-white">{found.map((item) => <li className="flex items-center justify-between gap-2 p-2" key={item.id}>
      <span>{item.name}{item.spec ? ` · ${item.spec}` : ""}{item.unit ? ` · ${item.unit}` : ""}</span>
      <Button disabled={picked.some((p) => p.id === item.id)} onClick={() => change([...picked, { ...item, quantity: "1" }])} size="sm" variant="outline">담기</Button></li>)}</ul> : null}
    {picked.length ? <ul className="space-y-1">{picked.map((item) => <li className="flex flex-wrap items-center gap-2" key={item.id}>
      <span className={`min-w-0 flex-1 ${stepper ? "break-words max-sm:basis-full" : ""}`}>{item.name}{item.spec ? ` · ${item.spec}` : ""}</span>
      {stepper ? <QuantityStepButton repeatEnabled aria-label={`수량 줄이기 · ${item.name}`} disabled={busy} onStep={() => step(item.id, -1)} variant="outline">−</QuantityStepButton> : null}
      <label className="flex items-center gap-1">수량<input aria-label={`${item.name} 수량`} className="maju-input h-11 w-24" disabled={busy && stepper} inputMode="decimal" onChange={(event) => change(picked.map((p) => p.id === item.id ? { ...p, quantity: event.target.value } : p))} onBlur={() => { if (stepper && item.quantity.trim() !== "" && Number(item.quantity) === 0) change(picked.filter(p => p.id !== item.id)); }} value={item.quantity} />{item.unit}</label>
      {stepper ? <QuantityStepButton repeatEnabled aria-label={`수량 늘리기 · ${item.name}`} disabled={busy || Number(item.quantity) >= 100000} onStep={() => step(item.id, 1)} variant="outline">＋</QuantityStepButton> : null}
      <Button onClick={() => change(picked.filter((p) => p.id !== item.id))} size="sm" variant="outline">빼기</Button></li>)}</ul> : null}
    {message ? <p className="rounded-lg bg-amber-50 p-2 text-amber-900" role="alert">{message}</p> : null}
    <div className="flex gap-2"><Button disabled={busy || !picked.length} onClick={() => void submit()}>{busy ? "추가 중…" : "주문에 추가"}</Button>
      <Button onClick={() => { setOpen(false); change([]); setMessage(""); }} variant="outline">닫기</Button></div>
  </section>;
}
