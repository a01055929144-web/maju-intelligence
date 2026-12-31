"use client";

import { useState } from "react";
import { Button } from "./ui/button";
import { ConfirmDialog } from "./ui/confirm-dialog";

export function CompanyPurchaseReset({ id, name }: { id: string; name: string }) {
  const [counts, setCounts] = useState<Record<string, number>>();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState(false);
  const url = `/api/admin/companies/${id}/data-reset`;
  async function run(write: boolean) {
    if (busy) return;
    setBusy(true);
    setConfirm(false);
    setMessage("");
    setCounts(undefined);
    try {
      const response = await fetch(url, write ? {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyName: typed }),
      } : { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) { setMessage(data.message); return; }
      if (write && data?.backupId) setMessage("초기화했습니다. 복구는 관리자에게 요청하세요.");
      else if (!write && Number.isSafeInteger(data?.product_catalog)) setCounts(data);
      else throw new Error();
    } catch { setMessage("처리 결과를 확인할 수 없습니다. 재실행 전 백업 기록을 확인하세요."); }
    finally { setBusy(false); setTyped(""); }
  }
  const blocked = counts && Object.entries(counts).some(([key, value]) => value > 0 && ["business_document_events", "store_order_lines", "delivery_event_items", "sales_quote_items", "customer_price_agreements", "inventory_stocktakes", "business_document_payment_allocations", "tax_invoice_documents", "other_docs", "other_moves", "other_entries"].includes(key));
  return <section className="maju-section-card space-y-3 p-4">
    <Button type="button" disabled={busy} variant="outline" onClick={() => void run(false)}>사용 전 초기화(상품·매입)</Button>
    {counts && <>
      <p>상품 {counts.product_catalog}건 · 매입 행 {counts.purchase_receipt_lines}건 · 자동 전표 {counts.business_documents}건 · 재고 이동 {counts.inventory_movements}건 · 원장 {counts.partner_ledger_entries}건</p>
      {blocked ? <p role="alert">거래 또는 사용 이력이 있어 초기화할 수 없습니다.</p> : <>
        <label className="block">회사명 직접 입력 ({name})<input className="block min-h-11 w-full rounded border px-2" autoComplete="off" value={typed} onChange={e => setTyped(e.target.value)} /></label>
        <Button type="button" variant="danger" disabled={busy || typed !== name} onClick={() => setConfirm(true)}>초기화 확인</Button>
      </>}
    </>}
    {confirm && <ConfirmDialog title="사용 전 초기화" message={`${name}의 상품·매입과 자동 전표, 재고 및 원장을 지웁니다. 복원은 관리자 SQL로만 가능합니다.`} confirmLabel="초기화 실행" onConfirm={() => void run(true)} onCancel={() => setConfirm(false)} />}
    <p role="status">{message}</p>
  </section>;
}
