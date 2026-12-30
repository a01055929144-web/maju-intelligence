"use client";

import { PurchaseUploadHistory } from "./purchase-import/purchase-upload-history";
import type { PurchaseImportRecoveryRow } from "@/domains/pricing/purchase-import-recovery";
import { formatWon } from "@/domains/shared/money";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { purchaseHistoryMoments, summarizePurchaseHistory, type PurchaseHistoryItem, type PurchaseHistoryMoment, type PurchaseHistoryRow } from "@/domains/pricing/purchase-receipt";
import { CommonDataTable, type CommonTableColumn } from "@/components/common-data-table";
import { Button } from "@/components/ui/button";

const money = formatWon;
type HistorySummary = PurchaseHistoryItem & ReturnType<typeof purchaseHistoryMoments>;

// 엑셀에서 열어도 업로드에서 온 이름과 규격을 수식으로 해석하지 않는다.
function csvText(value: string) {
  return /^[\t\r\n]|^\s*[=+@-]/.test(value) ? "'" + value : value;
}

const specAndUnit = (item: PurchaseHistoryItem) => [item.spec, item.unit || "단위 미지정"].filter(Boolean).join(" · ");
const supplierName = (item: PurchaseHistoryItem) => item.supplier || "매입처 미지정";

function renderMoment(value?: PurchaseHistoryMoment) {
  if (!value) return <span className="text-slate-400">-</span>;
  const costs = value.costs.map(money).join(" · ");
  return <span className="block sm:truncate" title={value.date + " " + costs}>
    <span className="block whitespace-nowrap text-slate-600 sm:inline">{value.date}</span>{" "}
    <span className="block font-semibold sm:inline">{costs}</span>
  </span>;
}

/** 11/4: 매일 올린 매입 엑셀의 품목별 단가 변동·수량을 한눈에 봅니다. */
export function PurchaseHistoryPanel({ batch, companyId, refreshKey, restore, uploadsEnabled, latestId, pending }: { readonly uploadsEnabled?: boolean; readonly latestId?: string; readonly pending?: readonly PurchaseImportRecoveryRow[]; readonly batch?: { fileName?: string; receiptDate?: string; rowCount: number; status: string }; readonly companyId: string; readonly refreshKey: number; readonly restore?: { disabled: boolean; label: string; run: () => void } }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [canCorrect, setCanCorrect] = useState(false);
  const [editing, setEditing] = useState<{ action: "correct" | "delete" | "add"; id?: string; receiptDate: string; productName: string; supplier: string; spec: string; unit: string; quantity: string; cost: string; revision: number } | null>(null);
  const [productQuery, setProductQuery] = useState("");
  const [productChoices, setProductChoices] = useState<Array<{ id: string; name: string; spec?: string; productCode?: string }>>([]);
  const [productId, setProductId] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [items, setItems] = useState<PurchaseHistoryItem[] | null>(null);
  const [error, setError] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [open, setOpen] = useState("");
  const detailId = useId();
  const detailRef = useRef<HTMLElement>(null);
  const [detail, setDetail] = useState<{ key: string; rows: PurchaseHistoryRow[]; page: number; hasMore: boolean; loading: boolean } | null>(null);

  useEffect(() => { setOpen(""); setDetail(null); }, [companyId, from, to, search]);

  useEffect(() => {
    let active = true;
    setItems(null);
    setError("");
    const params = new URLSearchParams({ companyId, summary: "1" });
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (search) params.set("search", search);
    void fetch(`/api/price-sheets/receipts?${params}`, { cache: "no-store" }).then(async (response) => {
      const payload = (await response.json().catch(() => null)) as { summary?: PurchaseHistoryItem[]; canCorrect?: boolean; message?: string } | null;
      if (!active) return;
      if (!response.ok || !payload?.summary) { setError(payload?.message || "매입 이력을 불러오지 못했습니다."); setItems([]); return; }
      setItems(payload.summary);
      setCanCorrect(payload.canCorrect === true);
    }).catch(() => { if (active) { setError("매입 이력을 불러오지 못했습니다. 다시 시도해 주세요."); setItems([]); } });
    return () => { active = false; };
  }, [companyId, from, to, search, refreshKey, reloadKey]);

  async function findProducts() {
    if (!productQuery.trim()) return;
    try {
      const response = await fetch(`/api/product-catalog?companyId=${encodeURIComponent(companyId)}&q=${encodeURIComponent(productQuery)}`, { cache: "no-store" });
      const payload = (await response.json().catch(() => null)) as { items?: typeof productChoices; message?: string } | null;
      if (!response.ok || !payload?.items) throw new Error(payload?.message || "상품을 찾지 못했습니다.");
      setProductChoices(payload.items.slice(0, 30));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "상품을 찾지 못했습니다."); }
  }

  async function saveCorrection() {
    if (!editing || saving) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/price-sheets/receipts", { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId, ...editing, productId: productId || undefined,
          quantity: editing.quantity === "" ? null : Number(editing.quantity), cost: editing.action === "delete" ? undefined : Number(editing.cost), reason, expectedRevision: editing.revision }) });
      const payload = (await response.json().catch(() => null)) as { message?: string } | null;
      if (!response.ok) throw new Error(payload?.message || "정정을 저장하지 못했습니다.");
      setEditing(null);
      setOpen("");
      setDetail(null);
      setProductChoices([]);
      setProductId("");
      setReason("");
      setReloadKey((value) => value + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "정정을 저장하지 못했습니다."); }
    finally { setSaving(false); }
  }

  const loadProductHistory = useCallback(async (item: PurchaseHistoryItem, nextPage = 1) => {
    setOpen(item.key);
    setDetail((current) => ({ key: item.key, rows: nextPage === 1 ? [] : current?.rows || [], page: nextPage, hasMore: false, loading: true }));
    const params = new URLSearchParams({ companyId, page: String(nextPage) });
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (item.productId) params.set("productId", item.productId);
    else params.set("lineKey", item.lineKey);
    if (item.supplier) params.set("supplier", item.supplier);
    try {
      const response = await fetch(`/api/price-sheets/receipts?${params}`, { cache: "no-store" });
      const payload = (await response.json()) as { rows?: PurchaseHistoryRow[]; hasMore?: boolean; message?: string };
      if (!response.ok || !payload.rows) throw new Error(payload.message || "품목 이력을 불러오지 못했습니다.");
      setDetail((current) => current?.key === item.key ? {
        key: item.key,
        rows: nextPage === 1 ? payload.rows! : [...current.rows, ...payload.rows!],
        page: nextPage,
        hasMore: payload.hasMore === true,
        loading: false
      } : current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "품목 이력을 불러오지 못했습니다.");
      setDetail((current) => current?.key === item.key ? { ...current, loading: false } : current);
    }
  }, [companyId, from, to]);

  const visibleItems = useMemo<HistorySummary[]>(() => (items || [])
    .filter((item) => !onlyChanged || item.changeAmount)
    .map((item) => ({ ...item, ...purchaseHistoryMoments(item.entries, batch?.receiptDate) })), [items, onlyChanged, batch?.receiptDate]);
  const activeItem = visibleItems.find((item) => item.key === open);
  const activeKey = activeItem?.key;
  useEffect(() => {
    if (activeKey) detailRef.current?.focus();
  }, [activeKey]);

  const columns = useMemo<CommonTableColumn<HistorySummary>[]>(() => [
    { key: "name", label: "품목", value: (item) => csvText(item.name), width: 160, sortable: true, render: (item) => (
      <Button aria-controls={open === item.key ? detailId : undefined} aria-expanded={open === item.key} className="min-h-11 text-left sm:block sm:max-w-full sm:min-h-0 sm:truncate" size="inline" title={item.name} variant="link"
        onClick={() => { if (open === item.key) setOpen(""); else void loadProductHistory(item); }} type="button">{item.name}</Button>
    ) },
    { key: "spec", label: "규격·단위", value: (item) => csvText(specAndUnit(item)), render: (item) => <span className="block sm:truncate" title={specAndUnit(item)}>{specAndUnit(item)}</span>, sortable: true },
    { key: "supplier", label: "매입처", value: (item) => csvText(supplierName(item)), render: (item) => <span className="block sm:truncate" title={supplierName(item)}>{supplierName(item)}</span>, sortable: true },
    { key: "date", label: "이번 업로드", value: (item) => item.upload?.date, width: 175, sortable: true, render: (item) => renderMoment(item.upload) },
    { key: "latestCost", label: "최근", value: (item) => item.recent?.costs[0], align: "right", width: 146, sortable: true, render: (item) => renderMoment(item.recent) },
    { key: "previousCost", label: "그 전", value: (item) => item.previous?.costs[0], align: "right", width: 146, sortable: true, render: (item) => renderMoment(item.previous) },
    { key: "change", label: "변동", value: (item) => item.changeAmount, align: "right", sortable: true, render: (item) => item.changeAmount ? (
      <span className={item.direction === "up" ? "block font-semibold text-rose-600 sm:truncate" : "block font-semibold text-teal-600 sm:truncate"}>
        {item.direction === "up" ? "▲" : "▼"} {money(Math.abs(item.changeAmount))}
        {item.changeRate != null ? <span className="ml-1">({Math.abs(item.changeRate)}%)</span> : null}
      </span>
    ) : "-" },
    { key: "range", label: "기간 최저~최고", value: (item) => item.minCost === item.maxCost ? String(item.minCost) : item.minCost + " ~ " + item.maxCost,
      align: "right", sortable: true, render: (item) => <span className="block sm:truncate">{item.minCost === item.maxCost ? money(item.minCost) : money(item.minCost) + " ~ " + money(item.maxCost)}</span> },
    { key: "quantity", label: "기간 수량", value: (item) => item.totalQuantity, align: "right", sortable: true,
      render: (item) => <span className="block sm:truncate">{item.totalQuantity ? item.totalQuantity.toLocaleString("ko-KR") + (item.unit ? " " + item.unit : "") : "-"}</span> },
    { key: "count", label: "횟수", value: (item) => item.count, align: "right", sortable: true },
  ], [detailId, loadProductHistory, open]);
  const dates = useMemo(() => new Set((items || []).flatMap((item) => item.entries.map((entry) => entry.date))).size, [items]);
  const up = (items || []).filter((item) => item.direction === "up").length;
  const down = (items || []).filter((item) => item.direction === "down").length;

  return (
    <section className="maju-section-card min-w-0 space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-semibold">매입 이력</h2>
        <span className="text-xs font-semibold text-slate-500">불러온 기록 기준 {dates}일 · 품목 {(items || []).length}개 · 인상 {up} · 인하 {down}</span>
        {!uploadsEnabled && restore ? <Button variant="outline" size="touch" disabled={restore.disabled} onClick={restore.run} type="button">{restore.label}</Button> : null}
        {canCorrect ? <button className="maju-button-secondary min-h-11" onClick={() => { setEditing({ action: "add", receiptDate: new Date().toISOString().slice(0, 10), productName: "", supplier: "", spec: "", unit: "", quantity: "", cost: "", revision: 0 }); setReason(""); setProductId(""); }} type="button">매입 줄 직접 추가</button> : null}
        <label className="text-xs">시작일 <input aria-label="매입 시작일" className="maju-input min-h-11" onChange={(event) => setFrom(event.target.value)} type="date" value={from} /></label>
        <label className="text-xs">종료일 <input aria-label="매입 종료일" className="maju-input min-h-11" onChange={(event) => setTo(event.target.value)} type="date" value={to} /></label>
        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600"><input checked={onlyChanged} onChange={(event) => setOnlyChanged(event.target.checked)} type="checkbox" />단가 바뀐 품목만</label>
        <form className="flex gap-1" onSubmit={(event) => { event.preventDefault(); setSearch(searchInput); }}>
          <input aria-label="이력 검색" className="maju-input min-h-11" onChange={(event) => setSearchInput(event.target.value)} placeholder="품목·코드·매입처 검색" value={searchInput} />
          <button className="maju-button-secondary min-h-11" type="submit">검색</button>
        </form>
        {(from || to || searchInput || search) ? <button className="maju-button-secondary min-h-11" onClick={() => { setFrom(""); setTo(""); setSearchInput(""); setSearch(""); }} type="button">전체 보기</button> : null}
      </div>
      {uploadsEnabled ? <PurchaseUploadHistory key={JSON.stringify([companyId, refreshKey, latestId, batch?.status])}
        companyId={companyId} latestId={latestId} pending={pending} restore={restore} /> : null}
      {batch ? <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm"><b>직전 업로드 묶음</b> · {batch.receiptDate || "날짜 미확인"} · {batch.fileName || "파일명 미확인"} · 원본 {batch.rowCount.toLocaleString("ko-KR")}행 · {batch.status === "restored" ? "되돌림 완료" : "저장 완료"}</p> : null}
      {error ? <div className="flex items-center gap-2 text-sm text-rose-700" role="alert">{error}<button className="maju-button-secondary min-h-11" onClick={() => setReloadKey((value) => value + 1)} type="button">다시 시도</button></div> : null}
      {activeItem ? <section aria-label={activeItem.name + " 매입 이력 상세"} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 scroll-mt-24" id={detailId} ref={detailRef} tabIndex={-1}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">{activeItem.name} · {activeItem.supplier || "매입처 미지정"}</h3>
          <Button onClick={() => setOpen("")} size="sm" type="button" variant="ghost">상세 닫기</Button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(detail?.key === activeItem.key ? summarizePurchaseHistory(detail.rows).find((group) => group.key === activeItem.key)?.entries || [] : []).map((entry, index, entries) => {
            const prev = entries[index + 1];
            const diff = prev ? entry.cost - prev.cost : 0;
            return <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs" key={entry.id || `${entry.date}-${index}`}>{entry.date.slice(5)} · <b>{money(entry.cost)}</b>{entry.corrected ? " · 정정됨" : ""}{diff ? <span className={diff > 0 ? " text-rose-600" : " text-teal-600"}> {diff > 0 ? "+" : ""}{diff.toLocaleString("ko-KR")}</span> : null}{entry.quantity ? ` · ${entry.quantity.toLocaleString("ko-KR")}${activeItem.unit ? activeItem.unit : ""}` : ""}{canCorrect && entry.correctable && entry.id ? <><Button aria-label={`${entry.date} ${activeItem.name} 매입 기록 정정`} variant="outline" onClick={() => { setEditing({ action: "correct", id: entry.id!, receiptDate: entry.date, productName: activeItem.name, supplier: activeItem.supplier, spec: activeItem.spec, unit: activeItem.unit, quantity: entry.quantity == null ? "" : String(entry.quantity), cost: String(entry.cost), revision: entry.correctionRevision || 0 }); setProductId(""); setProductChoices([]); setProductQuery(""); setReason(""); }} type="button">정정</Button><Button aria-label={`${entry.date} ${activeItem.name} 매입 기록 삭제`} size="touch" variant="danger" onClick={() => { setEditing({ action: "delete", id: entry.id!, receiptDate: entry.date, productName: activeItem.name, supplier: activeItem.supplier, spec: activeItem.spec, unit: activeItem.unit, quantity: entry.quantity == null ? "" : String(entry.quantity), cost: String(entry.cost), revision: entry.correctionRevision || 0 }); setReason(""); }} type="button">삭제</Button></> : null}</span>;
          })}
          {detail?.key === activeItem.key && detail.loading ? <span className="text-xs text-slate-500">품목 이력을 불러오는 중입니다.</span> : null}
          {detail?.key === activeItem.key && detail.hasMore ? <button className="maju-button-secondary min-h-11" onClick={() => void loadProductHistory(activeItem, detail.page + 1)} type="button">이 품목 이력 더 보기</button> : null}
        </div>
      </section> : null}
      <CommonDataTable columns={columns} emptyMessage="조회 조건에 맞는 매입 기록이 없습니다. 기간이나 검색어를 바꿔 보세요."
        filename="매입_이력.csv" loading={items === null} phoneCards rowKey={(item) => item.key} rows={visibleItems}
        selectable={false} settingsKey="purchase-history" />
      {editing ? <div className="space-y-2 rounded-lg border border-slate-200 p-3">
        <h3 className="font-semibold">{editing.action === "add" ? "매입 줄 직접 추가" : editing.action === "delete" ? "매입 기록 삭제" : "매입 기록 정정"}</h3>
        <p className="text-xs text-slate-600">원본과 감사 기록은 보존합니다. 현재 매입가·판매가는 이 줄이 해당 품목의 최신 날짜일 때만 다시 계산됩니다.</p>
        {editing.action === "add" ? <><label className="block text-sm">매입일 <input aria-label="직접 추가 매입일" className="maju-input w-full" onChange={(event) => setEditing({ ...editing, receiptDate: event.target.value })} type="date" value={editing.receiptDate} /></label><label className="block text-sm">품목명 <input aria-label="직접 추가 품목명" className="maju-input w-full" maxLength={200} onChange={(event) => setEditing({ ...editing, productName: event.target.value })} value={editing.productName} /></label><label className="block text-sm">매입처 <input aria-label="직접 추가 매입처" className="maju-input w-full" maxLength={120} onChange={(event) => setEditing({ ...editing, supplier: event.target.value })} value={editing.supplier} /></label></> : null}
        {editing.action !== "delete" ? <><div className="grid gap-2 sm:grid-cols-3"><label className="block text-sm">수량 <input aria-label="정정 수량" className="maju-input w-full" min="0" max="1000000000" onChange={(event) => setEditing({ ...editing, quantity: event.target.value })} step="0.001" type="number" value={editing.quantity} /></label><label className="block text-sm">규격 <input aria-label="정정 규격" className="maju-input w-full" maxLength={120} onChange={(event) => setEditing({ ...editing, spec: event.target.value })} value={editing.spec} /></label><label className="block text-sm">단위 <input aria-label="정정 단위" className="maju-input w-full" maxLength={40} onChange={(event) => setEditing({ ...editing, unit: event.target.value })} value={editing.unit} /></label></div><label className="block text-sm">단가(부가세 제외 원가) <input aria-label="정정 단가" className="maju-input w-full" min="0" max="1000000000" onChange={(event) => setEditing({ ...editing, cost: event.target.value })} step="0.01" type="number" value={editing.cost} /></label></> : null}
        {editing.action !== "delete" ? <><form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void findProducts(); }}><input aria-label="연결할 상품 검색" className="maju-input min-w-0 flex-1" onChange={(event) => { setProductQuery(event.target.value); setProductId(""); setProductChoices([]); }} placeholder="상품을 연결하거나 바꿀 때 검색" value={productQuery} /><button className="maju-button-secondary" type="submit">상품 찾기</button></form>{productChoices.length ? <select aria-label="정정할 상품 선택" className="maju-input w-full" onChange={(event) => setProductId(event.target.value)} value={productId}><option value="">기존 상품 유지</option>{productChoices.map((product) => <option key={product.id} value={product.id}>{product.productCode} · {product.name} {product.spec || ""}</option>)}</select> : null}</> : null}
        <label className="block text-sm">정정 사유 <input aria-label="정정 사유" className="maju-input w-full" maxLength={500} minLength={5} onChange={(event) => setReason(event.target.value)} placeholder="오입력 사유를 5자 이상 적어 주세요" value={reason} /></label>
        <div className="flex gap-2"><button className={editing.action === "delete" ? "maju-button-secondary min-h-11 text-rose-700" : "maju-button-primary min-h-11"} disabled={saving || (editing.action !== "delete" && (!editing.cost || (editing.action === "add" && !editing.productName.trim()))) || reason.trim().length < 5} onClick={() => void saveCorrection()} type="button">{saving ? "저장 중" : editing.action === "delete" ? "삭제 기록 저장" : editing.action === "add" ? "직접 추가" : "정정 저장"}</button><button className="maju-button-secondary min-h-11" onClick={() => setEditing(null)} type="button">취소</button></div>
      </div> : null}
    </section>
  );
}
