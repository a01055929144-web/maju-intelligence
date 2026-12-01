"use client";

import { useMemo, useState } from "react";
import { routeLinkCheck, type LinkCheckCustomer, type LinkCheckUnit } from "@/domains/delivery/route-link-check";

const MAX_SHOWN = 300;

/** 배송 편성 › 미연결 점검: 호차에 이어지지 않은 거래처·기사·차량을 세고, 거래처를 골라 한 번에 호차를 지정한다(저장 값 = 호차 이름). */
export function RouteLinkCheckPanel({ canManage, customers, units }: { canManage: boolean; customers: LinkCheckCustomer[]; units: LinkCheckUnit[] }) {
  const [rows, setRows] = useState(customers);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [unitName, setUnitName] = useState("");
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const check = useMemo(() => routeLinkCheck(rows, units), [rows, units]);
  const activeNames = units.filter((unit) => unit.isActive).map((unit) => unit.name);
  const shown = check.unlinkedCustomers.filter((customer) => !query.trim() || customer.name.includes(query.trim())).slice(0, MAX_SHOWN);

  async function assign() {
    if (!unitName || !selected.size || saving) return;
    setSaving(true); setMessage("호차를 지정하는 중입니다...");
    try {
      const response = await fetch("/api/customers/bulk-vehicle", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerIds: Array.from(selected), deliveryVehicle: unitName }) });
      const payload = await response.json().catch(() => null) as { message?: string; updated?: number } | null;
      if (!response.ok) throw new Error(payload?.message || "호차를 지정하지 못했습니다.");
      setRows((current) => current.map((customer) => selected.has(customer.id) ? { ...customer, deliveryVehicle: unitName } : customer));
      setMessage(`${selected.size}곳을 ${unitName}에 지정했습니다.`);
      setSelected(new Set());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "호차를 지정하지 못했습니다.");
    } finally { setSaving(false); }
  }

  const done = !check.unlinkedCustomers.length && !check.unitsWithoutDriver.length && !check.unitsWithoutVehicle.length;
  return (
    <section aria-label="배송 편성 미연결 점검" className="maju-section-card" data-testid="route-link-check">
      <div className="maju-card-header">
        <h2 className="text-xl font-black text-slate-950">미연결 점검</h2>
        <p className="mt-1 text-sm font-semibold text-slate-500">호차에 이어지지 않은 거래처·기사·차량입니다. 이어지지 않으면 코스·배송 완료 화면에서 빠집니다.</p>
      </div>
      <div className="grid gap-2 p-4 sm:grid-cols-3">
        <p className="rounded-lg border border-slate-200 p-3 text-sm" data-testid="link-check-customers"><strong className="text-lg">{check.unlinkedCustomers.length}</strong>곳 · 호차 없는 거래처
          <span className="block text-xs text-slate-500">비어 있음 {check.blankCustomerCount} · 등록 안 된 이름 {check.unknownVehicleCustomerCount}</span></p>
        <p className="rounded-lg border border-slate-200 p-3 text-sm" data-testid="link-check-drivers"><strong className="text-lg">{check.unitsWithoutDriver.length}</strong>대 · 기사 없는 호차
          {check.unitsWithoutDriver.length ? <span className="block text-xs text-slate-500">{check.unitsWithoutDriver.join(", ")}</span> : null}</p>
        <p className="rounded-lg border border-slate-200 p-3 text-sm" data-testid="link-check-vehicles"><strong className="text-lg">{check.unitsWithoutVehicle.length}</strong>대 · 차량 없는 호차
          {check.unitsWithoutVehicle.length ? <span className="block text-xs text-slate-500">{check.unitsWithoutVehicle.join(", ")}</span> : null}</p>
      </div>
      {done ? <p className="px-4 pb-4 text-sm font-bold text-teal-700">모두 연결돼 있습니다.</p> : null}
      {check.unlinkedCustomers.length ? <div className="space-y-3 px-4 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label="미연결 거래처 검색" className="min-h-11 rounded-lg border border-slate-200 px-3 text-sm" onChange={(event) => setQuery(event.target.value)} placeholder="거래처 이름 검색" value={query} />
          <button className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-bold" onClick={() => setSelected(new Set(shown.map((customer) => customer.id)))} type="button">보이는 {shown.length}곳 모두 선택</button>
          <select aria-label="지정할 호차" className="min-h-11 rounded-lg border border-slate-200 bg-white px-2 text-sm" disabled={!canManage} onChange={(event) => setUnitName(event.target.value)} value={unitName}>
            <option value="">호차 선택</option>{activeNames.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <button className="min-h-11 rounded-lg bg-teal-700 px-4 text-sm font-bold text-white disabled:opacity-50" disabled={!canManage || saving || !unitName || !selected.size} onClick={() => void assign()} type="button">호차 지정 ({selected.size})</button>
        </div>
        <ul className="grid max-h-80 gap-1 overflow-y-auto sm:grid-cols-2">{shown.map((customer) => <li key={customer.id}>
          <label className="flex min-h-11 items-center gap-2 rounded border border-slate-100 px-2 text-sm">
            <input checked={selected.has(customer.id)} disabled={!canManage} onChange={(event) => setSelected((current) => { const next = new Set(current); if (event.target.checked) next.add(customer.id); else next.delete(customer.id); return next; })} type="checkbox" />
            <span className="min-w-0 flex-1 truncate">{customer.name}</span>
            {customer.deliveryVehicle?.trim() ? <span className="shrink-0 text-xs text-amber-700">등록 안 됨: {customer.deliveryVehicle.trim()}</span> : null}
          </label></li>)}</ul>
        {check.unlinkedCustomers.length > MAX_SHOWN ? <p className="text-xs text-slate-500">처음 {MAX_SHOWN}곳만 보입니다. 검색하거나 지정한 뒤 다시 확인하세요.</p> : null}
      </div> : null}
      {message ? <p aria-live="polite" className="px-4 pb-4 text-sm font-bold text-slate-700" role="status">{message}</p> : null}
    </section>
  );
}
