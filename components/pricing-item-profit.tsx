"use client";

import { useEffect, useMemo, useState } from "react";
import { categoryParts } from "@/domains/pricing/margin-tree";
import { profitCategories, profitRows, type CostHistory, type ProfitRow } from "@/domains/pricing/item-profit";
import type { PriceItem, PriceState } from "@/domains/pricing/price-rules";
import { formatWon } from "@/domains/shared/money";
import { CommonDataTable, type CommonTableColumn } from "./common-data-table";
import { Button } from "./ui/button";
import { ErrorState } from "./ui/state";

const percent = (value: number | null) => value === null ? "—" : `${Number(value.toFixed(2))}%`;
const money = (value: number | null) => value === null ? "—" : formatWon(Math.round(value));
const itemColumns: CommonTableColumn<ProfitRow>[] = [
  { key: "name", label: "품목", value: row => row.name, searchable: true, sortable: true, mobileTitle: true },
  { key: "category", label: "구분", value: row => row.category, searchable: true, sortable: true, path: true },
  { key: "cost", label: "매입가", value: row => row.cost || null, render: row => money(row.cost || null), sortable: true, align: "right" },
  { key: "price", label: "판매가", value: row => row.price || null, render: row => money(row.price || null), sortable: true, align: "right" },
  { key: "profit", label: "개당 이익", value: row => row.profit, render: row => money(row.profit), sortable: true, align: "right" },
  { key: "profitRate", label: "이익률", value: row => row.profitRate, render: row => percent(row.profitRate), sortable: true, align: "right" },
  { key: "margin", label: "마진율", value: row => row.margin, render: row => percent(row.margin), sortable: true, align: "right" },
  { key: "target", label: "마진 기준", value: row => row.target, render: row => percent(row.target), sortable: true, align: "right" },
  { key: "status", label: "판정", value: row => row.cost <= 0 ? "매입가 없음" : row.price <= 0 ? "판매가 없음" : row.below ? "기준 미달" : "충족", sortable: true },
  { key: "change", label: "최근 매입 변동", value: row => row.change, sortable: true, wrap: true,
    render: ({ history, change }) => history ? <>
      <span>{change === null ? "비교 이력 없음" : `${change > 0 ? "+" : ""}${percent(change)} · ${money(history.previousCost!)} → ${money(history.latestCost)}`}</span>
      <span className="block text-xs">{history.latestDate} · {history.supplier || "매입처 미등록"}</span>
    </> : "—" }
];

type CategoryRow = ReturnType<typeof profitCategories>[number];
const categoryColumns: CommonTableColumn<CategoryRow>[] = [
  { key: "category", label: "구분", value: row => row.category, searchable: true, sortable: true, mobileTitle: true },
  { key: "count", label: "전체 품목", value: row => row.count, sortable: true },
  { key: "priced", label: "계산 품목", value: row => row.priced, sortable: true },
  { key: "cost", label: "평균 매입가", value: row => row.cost, render: row => money(row.cost), sortable: true, align: "right" },
  { key: "price", label: "평균 판매가", value: row => row.price, render: row => money(row.price), sortable: true, align: "right" },
  { key: "profitRate", label: "평균 이익률", value: row => row.profitRate, render: row => percent(row.profitRate), sortable: true, align: "right" },
  { key: "margin", label: "평균 마진율", value: row => row.margin, render: row => percent(row.margin), sortable: true, align: "right" },
  { key: "below", label: "기준 미달", value: row => row.below, sortable: true, align: "right" }
];

export function PricingItemProfit({ companyId, items, state }: { companyId: string; items: PriceItem[]; state: PriceState }) {
  const [history, setHistory] = useState<CostHistory[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<"all" | "below" | "fresh" | "categories">("all");
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/price-sheets/receipts?${new URLSearchParams({ companyId, summary: "1" })}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!Array.isArray(data.summary)) throw new Error();
        if (!controller.signal.aborted) setHistory(data.summary);
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [companyId]);

  const rows = useMemo(() => profitRows(items, state, history ?? []), [items, state, history]);
  const below = rows.filter(row => row.below);
  const fresh = rows.filter(row => row.fresh && row.change !== null && row.change !== 0);
  const categories = useMemo(() => profitCategories(rows), [rows]);
  const filters = [
    ["all", "전체 품목", rows.length], ["categories", "구분별", categories.length],
    ["below", "마진 기준 미달", below.length], ["fresh", "신선 품목 매입가 변동", history ? fresh.length : null]
  ] as const;
  return <section aria-label="품목 이익률" className="min-w-0 space-y-3">
    <div className="flex flex-wrap gap-2" role="group" aria-label="이익률 보기">
      {filters.map(([key, label, count]) => <Button type="button" key={key} aria-pressed={filter === key}
        variant={filter === key ? "default" : "outline"} onClick={() => setFilter(key)}>{label}{count !== null && ` ${count}`}</Button>)}
    </div>
    <p className="text-sm">기본 판매가에서 매입가를 뺀 이익을 판매가로 나누면 이익률, 매입가로 나누면 마진율입니다. 마진 기준은 상품 → 마진 그룹 → 회사 기본 순으로 적용합니다. 가격이 없는 품목은 계산에서 제외합니다.</p>
    {failed && <ErrorState message="매입 이력을 불러오지 못했습니다. 새로고침하면 변동을 다시 확인할 수 있습니다." />}
    {filter === "categories" ? <>
      <p className="text-sm">가격이 있는 품목의 단순 평균입니다. 판매 수량은 가중하지 않습니다.</p>
      <CommonDataTable columns={categoryColumns} rows={categories} rowKey={row => row.category} filename="구분별-이익률.csv" settingsKey="pricing-profit-categories" />
    </> : <>
      {filter === "fresh" && <p className="text-sm">신선·농산·축산·수산 등 분류에서 최근 매입처의 이전 단가와 비교합니다. 같은 날 여러 매입처가 있으면 가장 낮은 단가를 표시합니다. 가공·냉동·건조품은 제외합니다.</p>}
      <CommonDataTable columns={itemColumns} rows={filter === "below" ? below : filter === "fresh" ? fresh : rows}
        categoryKey={row => { const [major, minor] = categoryParts(row.category); return { major, minor }; }}
        rowKey={row => row.id} settingsKey="pricing-profit-items" filename="품목-이익률.csv"
        emptyMessage={filter === "fresh" && !history ? (failed ? "매입 이력 조회 실패" : "매입 이력 확인 중…") : "해당 품목이 없습니다."} />
    </>}
  </section>;
}
