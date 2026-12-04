"use client";

import { useEffect, useMemo, useState } from "react";
import type { CatalogChoice, Promotion } from "@/domains/pricing/document";
import { filterIndex, type IndexItem } from "@/domains/pricing/catalog-filter";
import { buildFolderTree, orderByFolder, toFolderOrder, type FolderOrder } from "@/domains/pricing/category-tree";
import { inFolder } from "@/domains/pricing/margin-tree";
import { formatWon } from "@/domains/shared/money";
import { SearchInput } from "@/components/ui/search-input";

/** 폴더 끌어 담기: 끌 때 담을 상품 id(최대 300개)를 실어 보낸다. 종이(PricingDocPaper)가 같은 이름으로 받는다. */
export const FOLDER_DRAG = "application/x-maju-products";
/** CC-35: 행사 카드 끌어 담기 — 끌 때 행사 id 목록(체크한 카드가 있으면 그 전부)을 싣는다. */
export const PROMO_DRAG = "application/x-maju-promotions";
const PAGE = 50;
const UNSORTED = "__unsorted__";

/**
 * 11/4: 문서 보기 왼쪽 — 상품관리 상품을 표로 보고 골라 담습니다.
 * 통합 검색 + 상세 조건(코드·상품명·규격·단위)으로 바로 거르고(입력 즉시), 보이는 줄의 판매가만 불러옵니다.
 * '행사·임박' 탭에서는 진행 중인 행사·유효기간 임박 상품을 담습니다.
 */
export function PricingProductPicker({
  added,
  busy,
  companyId,
  loadPrices,
  manager,
  onAdd,
  onAddPromotion,
  onAddPromotions,
  onOpenLibrary,
  onRefreshPromotions,
  promotions
}: {
  readonly added: ReadonlySet<string>;
  readonly busy: boolean;
  readonly companyId: string;
  readonly loadPrices: (ids: string[]) => Promise<CatalogChoice[]>;
  readonly manager: boolean;
  readonly onAdd: (items: CatalogChoice[]) => void;
  readonly onAddPromotion: (promotion: Promotion) => void;
  readonly onAddPromotions: (promotions: Promotion[]) => void;
  readonly onOpenLibrary: (kind: Promotion["badge"]) => void;
  readonly onRefreshPromotions: () => void;
  readonly promotions: readonly Promotion[];
}) {
  const [tab, setTab] = useState<"products" | "promotions">("products");
  const [index, setIndex] = useState<IndexItem[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [filters, setFilters] = useState({ all: "", code: "", name: "", spec: "", unit: "" });
  const [detail, setDetail] = useState(false);
  const [page, setPage] = useState(1);
  const [prices, setPrices] = useState<Record<string, CatalogChoice>>({});
  const [picked, setPicked] = useState<Set<string>>(new Set());
  // CC-35: 행사·임박 탭도 상품 탭처럼 체크 → "선택 N개 담기".
  const [pickedPromos, setPickedPromos] = useState<Set<string>>(new Set());
  // CC-26: 분류 폴더(상품관리와 같은 순서)로 거르고, 폴더를 통째로 담는다. 폴더 순서를 못 읽으면 이름순으로 계속 보여 준다.
  const [folder, setFolder] = useState("");
  const [folderOrder, setFolderOrder] = useState<FolderOrder>(new Map());
  const [folderMessage, setFolderMessage] = useState("");
  useEffect(() => {
    void fetch(`/api/price-sheets/folder-order?${new URLSearchParams({ companyId })}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { folders: [] }))
      .then((body: { folders?: Array<{ path: string; sortOrder: number }> }) => setFolderOrder(toFolderOrder(body.folders ?? [])))
      .catch(() => setFolderOrder(new Map()));
  }, [companyId]);

  useEffect(() => {
    let alive = true;
    void fetch(`/api/pricing-documents/catalog-index?companyId=${encodeURIComponent(companyId)}`, { cache: "no-store" })
      .then(async (r) => { const body = await r.json().catch(() => ({})); if (!r.ok) throw new Error(body.message || "상품 목록을 불러오지 못했습니다."); return body.items as IndexItem[]; })
      .then((items) => { if (alive) setIndex(items); })
      .catch((e) => { if (alive) { setIndex([]); setLoadError(e instanceof Error ? e.message : "상품 목록을 불러오지 못했습니다."); } });
    return () => { alive = false; };
  }, [companyId]);

  // 11/4: 단위 버튼은 지금 검색·조건에 맞는 상품들의 단위만(단위 조건 자체는 빼고 계산).
  const units = useMemo(() => {
    const count = new Map<string, number>();
    for (const item of filterIndex(index || [], { ...filters, unit: "" })) if (item.unit) count.set(item.unit, (count.get(item.unit) || 0) + 1);
    const list = Array.from(count.entries()).sort((a, b) => b[1] - a[1]).slice(0, 10);
    if (filters.unit && !count.has(filters.unit)) list.unshift([filters.unit, 0]);
    return list;
  }, [index, filters]);
  const tree = useMemo(() => buildFolderTree((index || []).flatMap((item) => (item.category ? [item.category] : [])), folderOrder), [index, folderOrder]);
  const inPickedFolder = (item: IndexItem) => !folder || (folder === UNSORTED ? !item.category : inFolder(item.category || "", folder));
  const filtered = useMemo(() => orderByFolder(filterIndex(index || [], filters).filter(inPickedFolder), folderOrder), [index, filters, folder, folderOrder]); // eslint-disable-line react-hooks/exhaustive-deps
  const folderItems = useMemo(() => (index || []).filter(inPickedFolder), [index, folder]); // eslint-disable-line react-hooks/exhaustive-deps
  const folderAddable = folderItems.filter((item) => !added.has(item.id));
  async function addFolder() {
    const ids = folderAddable.slice(0, 300).map((item) => item.id);
    if (!ids.length) return;
    setFolderMessage("");
    try {
      const choices: CatalogChoice[] = [];
      for (let start = 0; start < ids.length; start += 100) choices.push(...await loadPrices(ids.slice(start, start + 100)));
      onAdd(choices);
      setFolderMessage(`${choices.length}개 담음${folderItems.length - folderAddable.length ? ` · 이미 담긴 ${folderItems.length - folderAddable.length}개 건너뜀` : ""}${folderAddable.length > 300 ? ` · 한 번에 300개까지라 ${folderAddable.length - 300}개는 한 번 더 눌러 주세요` : ""}`);
    } catch (e) { setFolderMessage(e instanceof Error ? e.message : "폴더를 담지 못했습니다."); }
  }

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const visible = filtered.slice((page - 1) * PAGE, page * PAGE);
  const visibleKey = visible.map((item) => item.id).join(",");

  useEffect(() => { setPage(1); }, [filters, folder]);
  useEffect(() => {
    const missing = visibleKey ? visibleKey.split(",").filter((id) => !prices[id]) : [];
    if (!missing.length) return;
    let alive = true;
    void loadPrices(missing).then((items) => { if (alive) setPrices((prev) => { const next = { ...prev }; for (const item of items) next[item.id] = item; return next; }); }).catch(() => undefined);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleKey]);

  const setFilter = (key: keyof typeof filters, value: string) => setFilters((prev) => ({ ...prev, [key]: value }));
  const chosen = visible.filter((item) => picked.has(item.id) && !added.has(item.id)).map((item) => prices[item.id]).filter((item): item is CatalogChoice => Boolean(item));
  const selectable = visible.filter((item) => !added.has(item.id));
  const tabClass = (on: boolean) => `flex-1 px-3 py-2 text-sm font-bold ${on ? "border-b-2 border-teal-700 text-teal-800" : "text-slate-500"}`;
  const filterInput = "h-8 min-w-0 rounded border border-slate-300 px-2 text-xs";
  const activeDetail = [filters.code, filters.name, filters.spec, filters.unit].filter(Boolean).length;

  function toggle(id: string, on: boolean) {
    setPicked((prev) => { const next = new Set(prev); if (on) next.add(id); else next.delete(id); return next; });
  }

  return (
    <aside aria-label="상품 목록" className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)]">
      <div className="flex border-b border-slate-200" role="tablist">
        <button aria-selected={tab === "products"} className={tabClass(tab === "products")} onClick={() => setTab("products")} role="tab" type="button">상품 {index ? index.length.toLocaleString() : ""}</button>
        <button aria-selected={tab === "promotions"} className={tabClass(tab === "promotions")} onClick={() => setTab("promotions")} role="tab" type="button">행사·임박 {promotions.length || ""}</button>
      </div>
      {tab === "products" ? (
        <>
          <div className="space-y-1.5 p-2">
            <div className="flex gap-1.5">
              <SearchInput aria-label="추가할 품목 검색" className="flex-1" inputProps={{ maxLength: 100 }} onChange={(value) => setFilter("all", value)} placeholder="코드·상품명·규격·단위 한 번에 찾기" size="sm" value={filters.all} />
              <button aria-expanded={detail} className={`h-9 shrink-0 rounded-md border px-2 text-xs font-bold ${detail || activeDetail ? "border-teal-600 text-teal-800" : "border-slate-300"}`} onClick={() => setDetail((v) => !v)} type="button">상세{activeDetail ? ` ${activeDetail}` : ""}</button>
            </div>
            {tree.length ? <div className="flex gap-1.5">
              <select aria-label="분류 폴더" className="h-8 min-w-0 flex-1 rounded border border-slate-300 px-1 text-xs" onChange={(e) => { setFolder(e.target.value); setFolderMessage(""); }} value={folder}>
                <option value="">분류 전체 ({(index || []).length.toLocaleString()})</option>
                {tree.map((node) => <option key={node.path} value={node.path}>{"\u00a0\u00a0".repeat(node.depth)}{node.name} ({node.count})</option>)}
                {(index || []).some((item) => !item.category) ? <option value={UNSORTED}>미분류 ({(index || []).filter((item) => !item.category).length})</option> : null}
              </select>
              {folder ? <button className="h-8 shrink-0 rounded bg-teal-700 px-2 text-xs font-bold text-white disabled:bg-slate-300" disabled={busy || !folderAddable.length} onClick={() => void addFolder()} type="button">이 폴더 {folderAddable.length}개 담기</button> : null}
            </div> : null}
            {folder && folderAddable.length ? <span className="inline-block cursor-grab rounded border border-dashed border-teal-600 px-2 py-1 text-xs font-bold text-teal-800" draggable onDragStart={(e) => { e.dataTransfer.setData(FOLDER_DRAG, JSON.stringify(folderAddable.slice(0, 300).map((item) => item.id))); e.dataTransfer.effectAllowed = "copy"; }} title="끌어서 오른쪽 종이에 놓으면 이 폴더 상품이 담깁니다(위 버튼과 같음)">⠿ 이 폴더를 종이로 끌어 담기</span> : null}
            {folderMessage ? <p className="text-xs font-bold text-teal-800" role="status">{folderMessage}</p> : null}
            {detail ? (
              <div className="grid grid-cols-2 gap-1.5">
                <input aria-label="상품 코드로 거르기" className={filterInput} onChange={(e) => setFilter("code", e.target.value)} placeholder="상품 코드" value={filters.code} />
                <input aria-label="상품명으로 거르기" className={filterInput} onChange={(e) => setFilter("name", e.target.value)} placeholder="상품명" value={filters.name} />
                <input aria-label="규격으로 거르기" className={filterInput} onChange={(e) => setFilter("spec", e.target.value)} placeholder="규격 (예: 1kg)" value={filters.spec} />
                <button className="h-8 rounded border border-slate-300 text-xs" onClick={() => setFilters({ all: "", code: "", name: "", spec: "", unit: "" })} type="button">조건 지우기</button>
              </div>
            ) : null}
            {units.length ? (
              <div className="flex flex-wrap gap-1" role="group" aria-label="단위로 거르기">
                {units.map(([unit, count]) => <button aria-pressed={filters.unit === unit} className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${filters.unit === unit ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-600"}`} key={unit} onClick={() => setFilter("unit", filters.unit === unit ? "" : unit)} type="button">{unit} {count}</button>)}
              </div>
            ) : null}
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            <table className="w-full table-fixed text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-slate-500">
                <tr>
                  <th className="w-7 p-1.5"><input aria-label="보이는 상품 전체 선택" checked={selectable.length > 0 && selectable.every((item) => picked.has(item.id))} onChange={(e) => setPicked(e.target.checked ? new Set(selectable.map((item) => item.id)) : new Set())} type="checkbox" /></th>
                  <th className="p-1.5">상품명</th>
                  <th className="w-16 p-1.5">규격</th>
                  <th className="w-16 p-1.5 text-right">판매가</th>
                  <th className="w-9 p-1.5" />
                </tr>
              </thead>
              <tbody>
                {visible.map((item) => {
                  const inDoc = added.has(item.id);
                  const price = prices[item.id];
                  const label = item.displayName || item.name;
                  return (
                    <tr className={`border-t border-slate-100 ${inDoc ? "bg-slate-50 text-slate-400" : picked.has(item.id) ? "bg-teal-50" : ""}`} key={item.id}>
                      <td className="p-1.5"><input aria-label={`${label} 선택`} checked={inDoc || picked.has(item.id)} disabled={inDoc} onChange={(e) => toggle(item.id, e.target.checked)} type="checkbox" /></td>
                      <td className="p-1.5">
                        <span className="block truncate font-semibold" title={label}>{label}</span>
                        {item.code ? <span className="text-xs text-slate-400">{item.code}</span> : null}
                        {price?.taxType === "unknown" ? <span className="ml-1 text-xs font-bold text-amber-700">과세 확인 필요</span> : null}
                      </td>
                      <td className="truncate p-1.5" title={`${item.spec} ${item.unit}`}>{item.spec} {item.unit}</td>
                      <td className="p-1.5 text-right font-bold">{price ? price.price.toLocaleString() : "…"}</td>
                      <td className="p-1.5 text-right">{inDoc ? <span className="text-xs font-bold">담김</span> : <button aria-label={`${label} 담기`} className="rounded bg-teal-700 px-1.5 py-0.5 font-bold text-white disabled:bg-slate-300" disabled={busy || !price} onClick={() => price && onAdd([price])} type="button">+</button>}</td>
                    </tr>
                  );
                })}
                {index === null ? <tr><td className="p-4 text-center text-slate-500" colSpan={5}>상품 목록을 불러오는 중입니다.</td></tr> : !visible.length ? <tr><td className="p-4 text-center text-slate-500" colSpan={5}>{loadError || "조건에 맞는 상품이 없습니다."}</td></tr> : null}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200 p-2 text-xs">
            <button className="rounded border border-slate-300 px-2 py-1 font-bold" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} type="button">이전</button>
            <span>{page}/{pages} · {filtered.length.toLocaleString()}개</span>
            <button className="rounded border border-slate-300 px-2 py-1 font-bold" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} type="button">다음</button>
            <button className="ml-auto rounded bg-teal-700 px-3 py-1.5 font-bold text-white disabled:bg-slate-300" disabled={busy || !chosen.length} onClick={() => { onAdd(chosen); setPicked(new Set()); }} type="button">선택 {chosen.length}개 담기</button>
          </div>
        </>
      ) : (
        <div className="min-h-0 flex-1 space-y-2 overflow-auto p-2">
          {promotions.length ? promotions.map((p) => (
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs" draggable={!added.has(`promo:${p.id}`)} key={p.id} onDragStart={(e) => { const ids = pickedPromos.has(p.id) ? promotions.filter((x) => pickedPromos.has(x.id) && !added.has(`promo:${x.id}`)).map((x) => x.id) : [p.id]; e.dataTransfer.setData(PROMO_DRAG, JSON.stringify(ids)); e.dataTransfer.effectAllowed = "copy"; }}>
              {added.has(`promo:${p.id}`) ? null : <input aria-label={`${p.displayName} 선택`} checked={pickedPromos.has(p.id)} className="h-4 w-4" onChange={(e) => setPickedPromos((prev) => { const next = new Set(prev); if (e.target.checked) next.add(p.id); else next.delete(p.id); return next; })} type="checkbox" />}
              <span className="rounded bg-amber-200 px-1 font-bold text-amber-900">{p.badge}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{p.displayName}</span>
                <span className="text-amber-900">{formatWon(p.price)} · {p.endsOn}까지{p.stock !== null ? ` · 재고 ${p.stock}` : ""}</span>
              </span>
              {added.has(`promo:${p.id}`) ? <span className="font-bold text-slate-500">담김</span> : <button className="rounded bg-amber-600 px-2 py-1 font-bold text-white" disabled={busy} onClick={() => onAddPromotion(p)} type="button">담기</button>}
            </div>
          )) : <p className="p-3 text-center text-xs text-slate-500">진행 중인 행사·임박 상품이 없습니다.</p>}
          {pickedPromos.size ? <button className="w-full rounded-lg bg-amber-600 py-2 text-xs font-bold text-white" disabled={busy} onClick={() => { onAddPromotions(promotions.filter((p) => pickedPromos.has(p.id) && !added.has(`promo:${p.id}`))); setPickedPromos(new Set()); }} type="button">선택 {pickedPromos.size}개 담기</button> : null}
          <div className="flex gap-1.5">
            <button className="flex-1 rounded-lg border border-dashed border-amber-400 py-2 text-xs font-bold text-amber-900" onClick={() => onOpenLibrary("행사")} type="button">+ 행사 상품 등록</button>
            <button className="flex-1 rounded-lg border border-dashed border-amber-400 py-2 text-xs font-bold text-amber-900" onClick={() => onOpenLibrary("임박")} type="button">+ 임박 상품 등록</button>
            <button className="rounded-lg border border-slate-300 px-2 text-xs font-bold" disabled={busy} onClick={onRefreshPromotions} type="button">새로고침</button>
          </div>
        </div>
      )}
    </aside>
  );
}
