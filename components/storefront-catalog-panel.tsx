"use client";
import { TabButton, tabSegmentGroupClass } from "@/components/ui/tab-button";
import { formatWon } from "@/domains/shared/money";
import { useCallback, useEffect, useMemo, useState } from "react";
import { lastDispatchLabel, type CatalogLine } from "@/domains/pricing/storefront-catalog";
import { SearchInput } from "@/components/ui/search-input";
import { ErrorState } from "@/components/ui/state";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";

// CC-36a: 매장 주문 탭의 "전체 상품"(읽기 전용, 주문은 36c). 가격은 서버가 준 값만 보여 준다.
export type CatalogPage = { lines: CatalogLine[]; page: number; hasMore: boolean; marketPriceNotice: string; categories?: Array<[string, number]> };
const won = formatWon;

export async function fetchCatalogPage(token: string, page: number, q: string, received = false, deliveryDate?: string, productIds?: string[], category?: string): Promise<CatalogPage | null> {
  try {
    const response = await fetch("/api/storefront/catalog", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, page, q, ...(received ? { received: true } : {}), ...(deliveryDate ? { deliveryDate } : {}), ...(productIds?.length ? { productIds } : {}), ...(category && category !== "전체" ? { category } : {}) }) });
    return response.ok ? await response.json() as CatalogPage : null;
  } catch { return null; }
}

/** 12/15 대표: 전체 상품 · 받은 단가표 · 행사 · 임박 순서. 행사·임박은 받은 단가표 안에서 그 표시가 붙은 품목만. */
export type StoreBadgeFilter = "" | "행사" | "임박";
export function SourceToggle({ source, onChange, badge = "", onBadge, showAll = true }: {
  source: "doc" | "all"; onChange: (next: "doc" | "all") => void;
  badge?: StoreBadgeFilter; onBadge?: (next: StoreBadgeFilter) => void; showAll?: boolean;
}) {
  const options = ([
    ...(showAll ? [["all", "전체 상품"]] : []), ["doc", "받은 단가표"],
    ...(onBadge ? [["행사", "행사"], ["임박", "임박"]] : []),
  ] as Array<[string, string]>);
  const selected = (key: string) => key === "all" ? source === "all" : key === "doc" ? source === "doc" && !badge : badge === key;
  const pick = (key: string) => {
    if (key === "all") { onChange("all"); onBadge?.(""); return; }
    onChange("doc");
    onBadge?.(key === "doc" ? "" : key as StoreBadgeFilter);
  };
  return <div aria-label="상품 보기" className={`grid w-full sm:inline-grid sm:w-auto ${tabSegmentGroupClass}`} role="group" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
    {options.map(([key, label]) => <TabButton className="whitespace-nowrap px-2 sm:h-[44px] sm:px-4" role="button" selected={selected(key)} variant="segment" key={key} onClick={() => pick(key)} type="button">{label}</TabButton>)}
  </div>;
}

export function StorefrontCatalogPanel({ token, initial, deliveryDate }: { token: string; initial: CatalogPage; deliveryDate?: string }) {
  const [lines, setLines] = useState<CatalogLine[]>(initial.lines);
  const [page, setPage] = useState(initial.page);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [view, setView] = useState<"cards" | "table">("cards");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (nextPage: number, query: string, append: boolean) => {
    setBusy(true); setError("");
    const result = await fetchCatalogPage(token, nextPage, query, false, deliveryDate);
    setBusy(false);
    if (!result) { setError("전체 상품을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."); return; }
    setLines((current) => (append ? [...current, ...result.lines] : result.lines)); setPage(result.page); setHasMore(result.hasMore);
  }, [token, deliveryDate]);
  useEffect(() => { const timer = setTimeout(() => { if (q !== "") void load(1, q, false); }, 300); return () => clearTimeout(timer); }, [q, load]);

  const categories = useMemo(() => Array.from(new Set(lines.map((line) => line.category))).sort((a, b) => a.localeCompare(b, "ko")), [lines]);
  const shown = category ? lines.filter((line) => line.category === category) : lines;

  const priceCell = (line: CatalogLine) => line.isMarket
    ? <div className="text-right text-sm">
        <p className="font-semibold text-amber-900">시세 · 가격 미정</p>
        {line.todayBasePrice !== null ? <p className="text-xs">오늘 기준가 <b>{won(line.todayBasePrice)}</b></p> : null}
        {line.lastDispatch ? <p className="text-xs text-slate-600">{lastDispatchLabel(line.lastDispatch)}</p> : null}
        <p className="text-xs text-amber-800">{initial.marketPriceNotice}</p>
      </div>
    : <p className="text-right text-base font-bold">{line.price !== null ? won(line.price) : "가격 확인 필요"}</p>;

  return <section aria-label="전체 상품" className="space-y-3">
    <div className="flex flex-wrap items-center gap-2">
      <SearchInput aria-label="상품 검색" className="min-w-0 flex-1" onChange={setQ} placeholder="상품 이름 검색" value={q} />
      <div aria-label="보기" className={`inline-flex ${tabSegmentGroupClass}`} role="group">{(["cards", "table"] as const).map((v) => <TabButton className="sm:h-[44px]" role="button" selected={view === v} variant="segment" key={v} onClick={() => setView(v)} type="button">{v === "cards" ? "카드" : "표"}</TabButton>)}</div>
    </div>
    {categories.length > 1 ? <div aria-label="분류" className="flex flex-wrap gap-1.5" role="group">
      <Chip aria-pressed={category === ""} selected={category === ""} onClick={() => setCategory("")} type="button">전체</Chip>
      {categories.map((c) => <Chip aria-pressed={category === c} selected={category === c} key={c} onClick={() => setCategory(c)} type="button">{c}</Chip>)}
    </div> : null}
    {error ? <ErrorState message={error} /> : null}
    <p className="rounded border border-slate-200 bg-slate-50 p-2 text-xs text-slate-600" role="status">전체 상품 주문은 준비 중입니다. 지금은 가격만 확인할 수 있습니다.</p>
    <ul className={view === "table" ? "grid gap-1" : "grid gap-2 md:grid-cols-2 xl:grid-cols-3"}>{shown.map((line) => <li className={`rounded-lg border border-slate-200 bg-white p-3 ${view === "table" ? "md:grid md:grid-cols-[minmax(0,1fr)_260px] md:items-center md:gap-3" : ""}`} key={line.productId}>
      <div className="min-w-0"><p className="truncate font-semibold">{line.name}</p><p className="truncate text-xs text-slate-500">{[line.brand, line.spec, line.unit].filter(Boolean).join(" · ")}</p></div>
      <div className="mt-2 md:mt-0">{priceCell(line)}</div>
    </li>)}{!shown.length ? <li className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{busy ? "불러오는 중…" : "조건에 맞는 상품이 없습니다."}</li> : null}</ul>
    {hasMore ? <Button className="w-full" size="touch" variant="outline" disabled={busy} onClick={() => void load(page + 1, q, true)} type="button">{busy ? "불러오는 중…" : "더 보기"}</Button> : null}
  </section>;
}
