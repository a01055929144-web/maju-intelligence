"use client";

import { ArrowDown, ArrowUp, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/search-input";
import { StatusBadge } from "@/components/ui/status-badge";
import { filterIndex, type IndexItem } from "@/domains/pricing/catalog-filter";

export type FixedItemRow = { productId: string; name: string; code: string; spec: string; unit: string; quantity: string; inactive?: boolean; hiddenByStore?: boolean };
type Saved = Omit<FixedItemRow, "quantity"> & { defaultQuantity: number | null };

const MAX = 100;
const meta = (row: { code: string; spec: string; unit: string }) => [row.code, row.spec, row.unit].filter(Boolean).join(" · ");

export function CustomerFixedItemsTab({ companyId = "", customerId }: { companyId?: string; customerId: string }) {
  const [rows, setRows] = useState<FixedItemRow[] | null>(null);
  const [catalog, setCatalog] = useState<IndexItem[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(`/api/customers/fixed-items?${new URLSearchParams({ companyId, customerId })}`, { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || "즐겨찾기 품목을 불러오지 못했습니다.");
      setRows((body.items as Saved[]).map(({ defaultQuantity, ...item }) => ({ ...item, quantity: defaultQuantity === null ? "" : String(defaultQuantity) })));
      setDirty(false);
    } catch (e) { setError(e instanceof Error ? e.message : "즐겨찾기 품목을 불러오지 못했습니다."); }
  }, [companyId, customerId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    void fetch(`/api/pricing-documents/catalog-index?${new URLSearchParams({ companyId })}`, { cache: "no-store" })
      .then(async response => { const body = await response.json().catch(() => ({})); if (!response.ok) throw new Error(body.message); setCatalog(body.items); })
      .catch(e => setMessage(e instanceof Error && e.message ? e.message : "상품 목록을 불러오지 못해 품목을 추가할 수 없습니다."));
  }, [companyId]);

  if (error) return <div className="space-y-2"><p className="text-sm font-semibold text-rose-700" role="alert">{error}</p><Button onClick={() => void load()} type="button" variant="outline">다시 불러오기</Button></div>;
  if (!rows) return <p className="text-sm text-slate-500">즐겨찾기 품목을 불러오는 중…</p>;

  const change = (next: FixedItemRow[]) => { setRows(next); setDirty(true); setMessage(""); };
  async function save() {
    if (!rows) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/customers/fixed-items", { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId: companyId || undefined, customerId, items: rows.map(row => ({ productId: row.productId, defaultQuantity: row.quantity.trim() ? Number(row.quantity) : null })) }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || "저장하지 못했습니다.");
      setDirty(false); setMessage("저장했습니다.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "저장하지 못했습니다."); } finally { setBusy(false); }
  }
  return <FixedItemsEditor busy={busy} catalog={catalog} dirty={dirty} message={message} onChange={change} onSave={() => void save()} rows={rows} />;
}

export function FixedItemsEditor({ busy, catalog, dirty, message, onChange, onSave, rows }: {
  busy: boolean; catalog: readonly IndexItem[]; dirty: boolean; message: string; onChange: (rows: FixedItemRow[]) => void; onSave: () => void; rows: FixedItemRow[];
}) {
  const [query, setQuery] = useState("");
  const added = new Set(rows.map(row => row.productId));
  const found = query.trim() ? filterIndex(catalog, { all: query, code: "", name: "", spec: "", unit: "" }).filter(item => !added.has(item.id)).slice(0, 20) : [];
  const blocked = rows.some(row => row.inactive);
  const move = (index: number, step: -1 | 1) => { const next = [...rows]; [next[index], next[index + step]] = [next[index + step], next[index]]; onChange(next); };

  return <div className="space-y-3">
    <p className="text-sm text-slate-600">이 매장 주문 화면 맨 위에 보일 품목입니다. 매장 단가표에 있는 품목만 매장에 보입니다. 기본 수량은 비워 둘 수 있습니다.</p>
    <SearchInput aria-label="즐겨찾기 품목 검색" onChange={setQuery} placeholder="코드·상품명·규격으로 찾아 추가" value={query} />
    {query.trim() ? <ul aria-label="검색 결과" className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200">
      {found.map(item => <li className="flex items-center gap-2 p-2" key={item.id}>
        <span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold text-slate-900">{item.displayName || item.name}</span><span className="block text-xs text-slate-500">{meta(item)}</span></span>
        <Button disabled={busy || rows.length >= MAX} onClick={() => onChange([...rows, { productId: item.id, name: item.displayName || item.name, code: item.code, spec: item.spec, unit: item.unit, quantity: "" }])} size="sm" type="button" variant="outline">추가</Button>
      </li>)}
      {found.length ? null : <li className="p-3 text-sm text-slate-500">추가할 수 있는 품목이 없습니다.</li>}
    </ul> : null}
    {rows.length ? <ol className="divide-y divide-slate-100 rounded-md border border-slate-200">
      {rows.map((row, index) => <li className="flex flex-wrap items-center gap-2 p-2" key={row.productId}>
        <span className="w-6 shrink-0 text-sm font-semibold tabular-nums text-slate-500">{index + 1}</span>
        <span className="min-w-0 flex-1 basis-3/4 sm:basis-0">
          <span className="block break-words text-sm font-semibold text-slate-900">{row.name}</span>
          <span className="block text-xs text-slate-500">{meta(row)}</span>
          {row.inactive ? <StatusBadge tone="warning">판매 중지 · 빼야 저장됩니다</StatusBadge> : null}
          {row.hiddenByStore ? <StatusBadge tone="neutral">매장에서 숨김</StatusBadge> : null}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1">
          <input aria-label={`${row.name} 기본 수량`} className="h-11 w-20 rounded-md border border-slate-300 px-2 text-right text-sm tabular-nums sm:h-9" disabled={busy} inputMode="decimal"
            onChange={event => onChange(rows.map(item => item.productId === row.productId ? { ...item, quantity: event.target.value.replace(/[^0-9.]/g, "") } : item))} placeholder="수량" value={row.quantity} />
          <Button aria-label={`${row.name} 위로`} disabled={busy || index === 0} onClick={() => move(index, -1)} size="icon" type="button" variant="ghost"><ArrowUp aria-hidden className="h-4 w-4" /></Button>
          <Button aria-label={`${row.name} 아래로`} disabled={busy || index === rows.length - 1} onClick={() => move(index, 1)} size="icon" type="button" variant="ghost"><ArrowDown aria-hidden className="h-4 w-4" /></Button>
          <Button aria-label={`${row.name} 빼기`} disabled={busy} onClick={() => onChange(rows.filter(item => item.productId !== row.productId))} size="icon" type="button" variant="ghost"><X aria-hidden className="h-4 w-4" /></Button>
        </span>
      </li>)}
    </ol> : <p className="rounded-md border border-dashed border-slate-300 p-4 text-sm text-slate-600">즐겨찾기 품목이 없습니다. 위에서 품목을 찾아 추가하고 저장하세요.</p>}
    <div className="flex flex-wrap items-center gap-2">
      <Button disabled={busy || !dirty || blocked} onClick={onSave} type="button">{busy ? "저장 중…" : "즐겨찾기 저장"}</Button>
      <span className="text-sm text-slate-600">{rows.length}/{MAX}품목</span>
      {dirty ? <StatusBadge tone="warning">저장 전</StatusBadge> : null}
      {message ? <p className="text-sm font-semibold text-slate-800" role="status">{message}</p> : null}
    </div>
  </div>;
}
