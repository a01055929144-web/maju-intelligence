"use client";
import { useMemo, useState } from "react";
import { type PriceItem, type PriceState } from "@/domains/pricing/price-rules";
import { previewBulkMargin, needsSalesPrice } from "@/domains/pricing/bulk-preview";
import type { MarginTreeNode } from "@/domains/pricing/margin-tree";
import { categoryParts, inFolder } from "@/domains/pricing/margin-tree";
import type { PricingBulkCommand, PricingCommand } from "@/application/pricing/manage-price-sheets";
import { CommonDataTable, type CommonTableColumn } from "./common-data-table";
import { marginSource } from "./pricing-margin-group-options";
import { isLoss, isLowProfit, splitHidden } from "@/domains/pricing/price-health";
import { MoneyInput } from "./money-input";
import { useConfirm } from "./ui/confirm-dialog";
import { formatWon } from "@/domains/shared/money";
import { Button } from "@/components/ui/button";
import { CardButton } from "@/components/ui/card-button";

// CC-30a: 판매가 탭의 표 하나. 마진 칸·판매가 칸을 눌러 바로 고친다(저장 = 즉시 판매가 반영은 부모의 run이 한다).
// 출처 배지는 4종 중 이 화면에서 나오는 둘: `마진`(기본·분류·상품 — 작은 글씨로 어느 것인지) · `고정`. (`매장`·`행사`는 해당 탭에서.)
const source = (item: PriceItem, state: PriceState) => {
  const s = marginSource(item, state);
  if (s.kind === "direct") return { badge: "고정", detail: "마진 없이 정한 가격", tone: "bg-slate-900 text-white" };
  const detail = s.kind === "default" ? "기본" : s.kind === "item" ? "상품" : `분류 ${s.margin}%`;
  return { badge: "마진", detail, tone: "bg-emerald-100 text-emerald-800", title: `${detail}${s.margin !== null ? ` ${s.margin}%` : ""} → ${formatWon(item.price)}` };
};

export function PricingSalesPriceTable({ items, state, tree, folder, onFolder, busy, run, folderTools, catalog }: {
  items: PriceItem[]; state: PriceState; tree: MarginTreeNode[]; folder: string | null; onFolder: (path: string | null) => void;
  busy: boolean; run: (commands: Array<PricingCommand | PricingBulkCommand>, done: string, apply?: boolean) => Promise<void>; folderTools: React.ReactNode;
  catalog?: { prices: ReadonlyMap<string, number> } | null;
}) {
  const { confirm, confirmDialog } = useConfirm();
  const [chip, setChip] = useState<"zero" | "changed" | "fixed" | "loss" | "low" | "hidden" | null>(null);
  // CC-40: 숨긴(비활성) 상품은 기본 목록·개수·손해 경고·일괄 대상에서 뺀다. `숨긴 상품 N` 칩에서만 본다.
  const { visible: activeItems, hidden: hiddenAll } = useMemo(() => splitHidden(items), [items]);
  const hiddenItems = useMemo(() => hiddenAll.filter((item) => inFolder(item.category, folder)), [hiddenAll, folder]);
  const inScope = useMemo(() => activeItems.filter((item) => inFolder(item.category, folder)), [activeItems, folder]);
  // 바뀐 상품 = 매입가가 마지막 반영 때와 달라진 상품, 고정 가격 = 마진 없이 가격을 정한 상품.
  const changedItems = useMemo(() => inScope.filter((i) => i.appliedCost !== null && i.appliedCost !== i.cost), [inScope]);
  const fixedItems = useMemo(() => inScope.filter((i) => i.directPrice !== null), [inScope]);
  const [selected, setSelected] = useState<Set<string>>(new Set()); // CC-30a: 줄 선택 → 마진 일괄 변경·고정 해제(서버는 한 번에 300개까지)
  const [bulkOpen, setBulkOpen] = useState(false);
  const [treeOpen, setTreeOpen] = useState(true); // P5: 분류 트리 240px, 접으면 표가 전체 너비
  const [useRules, setUseRules] = useState(false);
  const [nearestWon, setNearestWon] = useState(false);
  const [bulkMargin, setBulkMargin] = useState("");
  function closeBulk() {
    setBulkOpen(false);
    setBulkMargin("");
    setNearestWon(false);
    setUseRules(false);
  }
  const lossItems = useMemo(() => inScope.filter(isLoss), [inScope]);
  const lowItems = useMemo(() => inScope.filter((i) => isLowProfit(i, state.defaultMargin)), [inScope, state.defaultMargin]);
  const zeroItems = useMemo(() => inScope.filter(needsSalesPrice), [inScope]);
  const missingPrices = zeroItems.filter(item => item.directPrice === null);
  const rows = chip === "zero" ? zeroItems : chip === "changed" ? changedItems : chip === "fixed" ? fixedItems : chip === "loss" ? lossItems : chip === "low" ? lowItems : chip === "hidden" ? hiddenItems : inScope;
  const columns: CommonTableColumn<PriceItem>[] = [
    { key: "name", label: "상품", value: (i) => i.name, sortable: true, searchable: true, weight: 3, render: (i) => <span className="font-semibold">{i.name}{!i.active ? <span className="text-xs text-slate-400"> (비활성)</span> : null}</span> },
    { key: "category", path: true, label: "분류", value: (i) => i.category || "미분류", sortable: true, searchable: true, priority: 3 },
    { key: "cost", label: "매입가", value: (i) => i.cost, align: "right", sortable: true, priority: 2, width: 96, render: (i) => formatWon(i.cost) },
    { key: "margin", label: "마진", value: (i) => marginSource(i, state).margin, align: "right", sortable: true, width: 104, render: (i) => {
      const s = marginSource(i, state);
      return <input aria-label={`${i.name} 마진율`} className="h-8 w-16 rounded border border-slate-300 px-1.5 text-right text-sm disabled:bg-slate-100" defaultValue={i.itemMargin ?? ""} disabled={busy || s.kind === "direct" || chip === "hidden"} inputMode="decimal" key={`m-${i.id}-${i.itemMargin}-${i.directPrice}`}
        onBlur={(e) => {
          const raw = e.currentTarget.value.trim();
          if (raw === String(i.itemMargin ?? "")) return;
          const margin = raw === "" ? null : Number(raw);
          if (margin !== null && (!Number.isFinite(margin) || margin < 0 || margin > 1000)) { e.currentTarget.value = String(i.itemMargin ?? ""); return; }
          void run([{ action: "item-margin", productId: i.id, margin }], `${i.name} 마진을 ${margin === null ? "상속(분류·기본)으로 되돌렸습니다" : `${margin}%로 바꿨습니다`}.`);
        }}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.currentTarget.value = String(i.itemMargin ?? ""); e.currentTarget.blur(); } }}
        placeholder={s.margin !== null ? String(s.margin) : "-"} /> ;
    } },
    { key: "price", label: "판매가", value: (i) => i.price, align: "right", sortable: true, width: 120, render: (i) => (
      <MoneyInput ariaLabel={`${i.name} 판매가`} className="h-8 w-24 rounded border border-slate-300 px-1.5 text-right text-sm font-bold" disabled={busy || chip === "hidden"} key={`p-${i.id}-${i.price}-${i.directPrice}`} value={i.price}
        onCommit={async (price) => {
          if (price === null || price < 0) return; // 비우거나 음수면 원래 값 유지
          // 판매가를 직접 넣으면 마진이 아니라 고정 가격이 된다 — 매입가가 바뀌어도 안 따라가니 한 번 확인.
          if (!await confirm({ body: `${i.name}: 이 상품은 매입가가 바뀌어도 ${formatWon(price)}으로 고정됩니다.\n마진으로 계산하려면 취소하고 마진 칸에 넣으세요.`, confirmLabel: "고정", tone: "default" })) return;
          void run([{ action: "direct", productId: i.id, price }], `${i.name} 판매가를 ${formatWon(price)}으로 고정했습니다.`);
        }} />
    ) },
    ...(catalog ? [
      { key: "catalog-price", label: "이 카탈로그 판매가", value: (i: PriceItem) => catalog.prices.get(i.id) ?? 0, align: "right" as const, sortable: true, width: 148, render: (i: PriceItem) => formatWon(catalog.prices.get(i.id) ?? 0) },
      { key: "catalog-delta", label: "차이(%)", value: (i: PriceItem) => i.price > 0 ? ((catalog.prices.get(i.id) ?? 0) / i.price - 1) * 100 : null, align: "right" as const, sortable: true, width: 96, render: (i: PriceItem) => { const price = catalog.prices.get(i.id); if (price === undefined || i.price <= 0) return "-"; const delta = Math.round(((price / i.price) - 1) * 1000) / 10; return `${delta > 0 ? "+" : ""}${delta}%`; } },
    ] : []),
    { key: "profit", label: "이익", value: (i) => i.price - i.cost, align: "right", sortable: true, priority: 2, width: 100, render: (i) => <span className={i.price - i.cost <= 0 ? "font-bold text-rose-700" : ""}>{formatWon(i.price - i.cost)}</span> },
    { key: "source", label: "출처", value: (i) => { const s = source(i, state); return `${s.badge} ${s.detail}`; }, priority: 3, width: 180, render: (i) => {
      const s = source(i, state);
      return <span className="inline-flex items-center gap-1" title={s.title}><span className={`rounded px-1.5 py-0.5 text-xs font-bold ${s.tone}`}>{s.badge}</span><span className="text-xs text-slate-500">{s.detail}</span>
        {i.directPrice !== null ? <Button className="text-xs" size="inline" variant="link" disabled={busy || chip === "hidden"} onClick={() => void run([{ action: "direct", productId: i.id, price: null }], `${i.name} 고정 가격을 풀고 마진으로 계산합니다.`)} type="button">마진으로 계산</Button> : null}</span>;
    } },
  ];
  const targets = rows.filter(item => selected.has(item.id));
  const ids = targets.map(item => item.id);
  const tooMany = ids.length > 300;
  const bulk = async (command: PricingBulkCommand, done: string) => { await run([command], done); setSelected(new Set()); closeBulk(); };
  const marginValue = Math.round(Number(bulkMargin) * 100) / 100;
  const marginOk = useRules || (bulkMargin.trim() !== "" && Number.isFinite(marginValue) && Number(bulkMargin) >= 0 && Number(bulkMargin) <= 1000);
  const preview = bulkOpen && marginOk && !tooMany ? previewBulkMargin(targets, state, useRules ? null : marginValue, nearestWon) : [];
  const changes = preview?.filter(row => row.item.directPrice === null && row.price > 0);
  return <div className={`grid gap-4 lg:items-start ${treeOpen ? "lg:grid-cols-[240px_minmax(0,1fr)]" : "lg:grid-cols-[auto_minmax(0,1fr)]"}`}>
    {confirmDialog}
    {!treeOpen ? <Button aria-expanded={false} className="text-xs" size="sm" variant="outline" onClick={() => setTreeOpen(true)} type="button">분류 펼치기 ▸</Button> : null}
    <aside aria-label="분류" className={`space-y-1 rounded-lg border border-slate-200 bg-white p-2 ${treeOpen ? "" : "hidden"}`}>
      <button aria-expanded className="h-7 w-full text-right text-xs font-bold text-slate-500" onClick={() => setTreeOpen(false)} type="button">◂ 분류 접기</button>
      <CardButton aria-pressed={folder === null} className="flex items-center justify-between px-3 py-2 text-sm font-bold" onClick={() => onFolder(null)} type="button"><span>전체</span><span className="text-xs text-slate-500">{items.length}</span></CardButton>
      {tree.map((node) => <CardButton aria-pressed={folder === node.path} className="flex min-h-9 items-center justify-between gap-2 py-1.5 pr-3 text-sm" key={node.path} onClick={() => onFolder(node.path)} style={{ paddingLeft: 12 + node.depth * 12 }} type="button">
        <span className={`truncate ${node.depth === 0 ? "font-bold" : ""}`}>{node.name}</span><span className="shrink-0 text-xs text-slate-500">{node.badge} · {node.count}</span></CardButton>)}
      {folder ? <div className="border-t pt-2">{folderTools}</div> : null}
    </aside>
    <div className="min-w-0 space-y-2">
      {ids.length ? <div aria-label="일괄 변경" className="flex flex-wrap items-center gap-2 rounded-lg border border-teal-300 bg-teal-50 px-3 py-2 text-sm" role="group">
        <b>{ids.length}개 선택</b>
        {bulkOpen ? <>
          <label><input type="checkbox" checked={useRules} onChange={e => setUseRules(e.target.checked)} /> 상품별 → 구분별 → 기본 마진 순으로 적용</label>
          <label><input type="checkbox" checked={nearestWon} onChange={e => setNearestWon(e.target.checked)} /> 1원 단위 반올림 후 고정가로 저장</label>
          {nearestWon && <p>다음 매입가 변경 시 자동 계산하려면 고정을 해제하세요.</p>}
          <input disabled={useRules} aria-label="일괄 마진율" className="h-8 w-16 rounded border border-slate-300 px-1.5 text-right" inputMode="decimal" onChange={(e) => setBulkMargin(e.target.value)} placeholder="12" value={bulkMargin} />%
          {preview && preview.some(row => row.item.directPrice !== null || !row.price) &&
            <p role="status">고정가와 계산 결과가 0원인 상품은 이번 변경에서 제외합니다.</p>}
          {preview === null && <span role="alert">계산할 수 없는 판매가가 있습니다. 매입가와 마진율을 확인하세요.</span>}
          {preview && preview.length > 0 && <details open className="w-full">
            <summary className="min-h-11 cursor-pointer py-3 font-semibold">적용 전 미리보기 · 기본 판매가 {ids.length}개</summary>
            <ul className="max-h-56 divide-y overflow-auto" aria-live="polite">
              {preview.map(({ item, price, rate, rounding }) => {
                return <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span className="break-all">{item.name}{item.directPrice !== null ? " (고정 유지)" : ` · 매입가 ${formatWon(item.cost)} · ${rate}% · ${nearestWon ? "1원 반올림" : rounding + "원 올림"}`}</span>
                  <span className="tabular-nums">{formatWon(item.price)} → {formatWon(price)}</span>
                </li>;
              })}
            </ul>
          </details>}
          <Button size="sm" className="min-h-[36px] px-3" disabled={busy || tooMany || !marginOk || !changes?.length} onClick={async () => {
            if (!changes?.length) return;
            const ruleLabel = useRules ? "상품·구분·기본 마진" : `마진 ${marginValue}%`;
            if (!await confirm({
              title: "판매가 변경 확인",
              body: `선택한 상품 중 ${changes.length}개에 ${ruleLabel}을 적용합니다. ${nearestWon ? "1원 단위 반올림한 고정가로 저장합니다." : "기존 올림 단위를 사용합니다."} 고정가는 유지됩니다. 회사 전체 반영 대기 ${state.pendingCount}건도 함께 계산되며 공개 중인 매장 가격이 달라질 수 있습니다.`,
              confirmLabel: "확인", tone: "default",
            })) return;
            const productIds = changes.map(row => row.item.id);
            if (nearestWon) {
              await run(changes.map(({ item, price }) => ({ action: "direct", productId: item.id, price })), `${changes.length}개 상품에 반올림한 고정가를 적용했습니다.`);
            } else if (useRules) {
              await run([{ action: "recalculate" }], "기존 마진 규칙으로 반영 대기 전체를 계산했습니다.", false);
            } else {
              await bulk({ action: "bulk-margin", productIds, margin: marginValue }, `${productIds.length}개 상품의 마진을 ${marginValue}%로 바꿨습니다.`);
              return;
            }
            setSelected(new Set());
            closeBulk();
          }} type="button">적용</Button>
          <Button className="min-h-[36px] text-xs text-slate-600" size="inline" variant="link" onClick={closeBulk} type="button">취소</Button>
        </> : <button className="maju-button-primary min-h-[36px] px-3" disabled={busy || tooMany} onClick={() => setBulkOpen(true)} type="button">마진 일괄 변경</button>}
        <Button className="min-h-[36px]" variant="outline" disabled={busy || tooMany || bulkOpen} onClick={() => void bulk({ action: "bulk-direct", productIds: ids, price: null }, `${ids.length}개 상품의 고정 가격을 풀고 마진으로 계산합니다.`)} type="button">고정 해제</Button>
        <Button className="min-h-[36px] text-xs text-slate-600" size="inline" variant="link" onClick={() => { setSelected(new Set()); closeBulk(); }} type="button">선택 해제</Button>
        {tooMany ? <span className="text-xs font-bold text-rose-700">한 번에 300개까지 바꿀 수 있습니다.</span> : null}
      </div> : <Button className="self-start text-xs" size="inline" variant="link" disabled={!rows.length} onClick={() => setSelected(new Set(rows.slice(0, 300).map((i) => i.id)))} type="button">이 목록 선택{rows.length > 300 ? " (앞 300개)" : ""}</Button>}
      {missingPrices.length > 0 && <Button disabled={busy} variant="outline" type="button" onClick={() => {
        const missing = missingPrices.slice(0, 300);
        setChip("zero");
        setSelected(new Set(missing.map(item => item.id)));
        setUseRules(true);
        setNearestWon(false);
        setBulkOpen(true);
      }}>판매가 0원 상품 미리보기{missingPrices.length > 300 ? " (앞 300개)" : ""}</Button>}
      <div aria-label="필터" className="flex flex-wrap gap-1.5" role="group">
        {([["zero", "판매가 0 상품만", zeroItems.length, "amber"], ["changed", "바뀐 상품", changedItems.length, ""], ["fixed", "고정 가격", fixedItems.length, ""], ["loss", "손해", lossItems.length, "rose"], ["low", "이익 낮음", lowItems.length, "amber"], ["hidden", "숨긴 상품", hiddenItems.length, "gray"]] as const).filter(([id, , n]) => n > 0 || id === chip).map(([id, label, n, tone]) =>
          <Button variant="ghost" size="inline" aria-pressed={chip === id} className={`min-h-[32px] rounded-full border px-3 text-xs font-bold ${chip === id ? "border-teal-700 bg-teal-700 text-white" : tone === "rose" ? "border-rose-300 bg-rose-50 text-rose-800" : tone === "amber" ? "border-amber-300 bg-amber-50 text-amber-900" : tone === "gray" ? "border-slate-300 bg-slate-100 text-slate-500" : "border-slate-300 bg-white text-slate-600"}`} key={id} onClick={() => { setSelected(new Set()); closeBulk(); setChip(chip === id ? null : id); }} type="button">{label} {n}</Button>)}
      </div>
      {chip === "hidden" ? <p className="text-sm text-slate-600" role="status">숨긴 상품은 가격·문서·주문 화면에 나오지 않습니다. 다시 판매하려면 <a className="font-bold text-teal-700 underline" href="/revenue/products">상품관리</a>에서 되살려 주세요.</p> : null}
      {lossItems.length && chip !== "loss" ? <p className="text-sm font-bold text-rose-700"><Button size="inline" variant="link" onClick={() => setChip("loss")} type="button">손해 {lossItems.length}개</Button> — 이익이 0원 이하인 상품입니다.</p> : null}
      <CommonDataTable selection={{ selected, onChange: setSelected }} categoryKey={(i) => { const parts = categoryParts(i.category || ""); return { major: parts[0], minor: parts[1] }; }} columns={columns} emptyMessage="해당 상품이 없습니다. 매입가를 먼저 올려 주세요." filename="판매가.csv" rowKey={(i) => i.id} rows={rows} settingsKey="pricing-sales-price-v2" />
    </div>
  </div>;
}
