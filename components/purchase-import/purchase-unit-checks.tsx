"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CheckRows } from "@/components/purchase-import/checklist/checklist-panel";
import { unitKey, validConversionQuantity } from "@/domains/inventory/purchase-conversion";

type UnitRow = {
  rowNumber: number;
  productId: string;
  name: string;
  purchaseUnit: string;
  salesUnit: string;
};

export function PurchaseUnitChecks({ companyId, rows }: { companyId: string; rows: UnitRow[] }) {
  const groups = new Map<string, { row: UnitRow; numbers: number[] }>();
  for (const row of rows) {
    const key = JSON.stringify([companyId, row.productId, unitKey(row.purchaseUnit), unitKey(row.salesUnit)]);
    const group = groups.get(key);
    if (group) group.numbers.push(row.rowNumber);
    else groups.set(key, { row, numbers: [row.rowNumber] });
  }
  return <CheckRows rows={Array.from(groups, ([key, { row, numbers }]) => ({
    key,
    text: `원본 ${numbers.join(", ")}행 · ${row.name} · 매입 ${row.purchaseUnit} → 판매 ${row.salesUnit}`,
    action: row.purchaseUnit === "미기재" ? "매입 단위 입력 필요" : row.salesUnit === "미지정" || !row.salesUnit.trim()
      ? "상품관리에서 판매 단위 입력 필요"
      : <PurchaseUnitRegistration key={key} companyId={companyId} row={row} />,
  }))} />;
}

function PurchaseUnitRegistration({ companyId, row }: { companyId: string; row: UnitRow }) {
  const [open, setOpen] = useState(false);
  const [quantity, setQuantity] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const value = Number(quantity);

  async function save() {
    if (busy || !validConversionQuantity(value)) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "conversion", companyId, productId: row.productId, unitName: row.purchaseUnit,
          masterUnit: row.salesUnit, baseQuantity: value, isBase: false, isConfirmed: true }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.message || "환산을 저장하지 못했습니다.");
      }
      setSaved(`등록 확인 · 1${row.purchaseUnit} = ${value}${row.salesUnit} · 매입 저장 시 서버에서 재확인`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "등록 결과를 확인해 주세요.");
    } finally { setBusy(false); }
  }

  if (saved) return <span role="status" className="font-semibold text-teal-800">{saved}</span>;
  if (!open) return <Button type="button" size="sm" variant="outline" aria-label={`${row.name} ${row.purchaseUnit} 환산 등록`} onClick={() => setOpen(true)}>환산 등록</Button>;
  return <div className="flex flex-wrap items-center gap-2 text-sm">
    <label className="flex items-center gap-2">
      1{row.purchaseUnit} =
      <input aria-label={`${row.name} 1${row.purchaseUnit}당 ${row.salesUnit} 수량`} className="maju-input w-28" type="number"
        min="0.001" max="99999999999.999" step="0.001" placeholder="수량" value={quantity} disabled={busy}
        onChange={event => { setQuantity(event.target.value); setError(""); }}
        onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void save(); } }} />
      {row.salesUnit}
    </label>
    <Button type="button" size="sm" disabled={busy || !validConversionQuantity(value)} onClick={() => void save()}>{busy ? "저장 중" : "확인 등록"}</Button>
    <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { setOpen(false); setError(""); }}>취소</Button>
    {error && <span role="alert" className="w-full text-rose-700">{error}</span>}
  </div>;
}
