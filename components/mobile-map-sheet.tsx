"use client";

import { MobileButton, MobileChip } from "@/components/ui/mobile/mobile-button";
import { useEffect, useState, type ReactNode } from "react";
import { ChevronRight, Crosshair, Navigation, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { BottomSheet } from "@/components/ui/mobile";
import type { SheetHeight } from "@/components/ui/mobile/bottom-sheet";
import { StoreAreaRangeFilter } from "@/components/map/store-area-range-filter";
import { formatStoreArea, formatStoreAreaFilterLabel, type StoreAreaFilter, type StoreAreaUnit } from "@/domains/lead/store-area";
import { Button } from "@/components/ui/button";

export type MobileMapSheetItem = {
  address?: string;
  id: string;
  kind: "new" | "sales" | "reminder";
  name: string;
  storeAreaSqm?: number | null;
};

export function MobileMapSheet({ areaFilter, areaUnit, filter, items, knownAreaCount, onAreaFilterChange, onAreaUnitChange, onFilterChange, onLocate, onOpen, onSortChange, routeNext, scopeFilters, scopeSummary, selectedId, sort }: {
  areaFilter: StoreAreaFilter;
  areaUnit: StoreAreaUnit;
  filter: "new" | "sales" | "reminder" | "route";
  items: readonly MobileMapSheetItem[];
  knownAreaCount: number;
  onAreaFilterChange(value: StoreAreaFilter): void;
  onAreaUnitChange(value: StoreAreaUnit): void;
  onFilterChange(value: "new" | "sales" | "reminder" | "route"): void;
  onOpen(id: string): void;
  onSortChange(value: "sales" | "near"): void;
  /** 12/27: 시트 제목 옆 [내 위치] — 누르면 지도를 내 위치로 옮긴다. */
  onLocate?: () => void;
  /** 12/27 가는 길: 다음 매장 길 안내 + 동선 요약. */
  routeNext?: { label: string; onPress: () => void; summary: string };
  scopeFilters?: ReactNode;
  scopeSummary?: string;
  selectedId?: string;
  sort: "sales" | "near";
}) {
  // 12/27 대표 "아래 창이 너무 작아": 처음부터 화면 절반, 끌어 올리거나 내릴 수 있다.
  const [height, setHeight] = useState<SheetHeight>("medium");
  const [limit, setLimit] = useState(30);
  useEffect(() => {
    if (selectedId) setHeight("medium");
  }, [selectedId]);
  useEffect(() => setLimit(30), [filter, sort]);
  return (
    <BottomSheet aboveBottomNav headerAction={onLocate ? <MobileButton aria-label="내 위치" className="shrink-0 gap-1 text-xs" onClick={onLocate} size="sm" type="button" variant="secondary"><Crosshair aria-hidden="true" className="h-4 w-4" />내 위치</MobileButton> : null} height={height} mode="docked" onHeightChange={setHeight} title="지도 목록">
      {/* 12/15 대표: '가는 길'(다음 정류장 가는 길의 리드)도 새 화면 지도에서 바로. */}
      {routeNext ? <div className="mb-3 space-y-2 rounded-lg border p-3" data-testid="visit-route-next">
        <p className="text-xs font-semibold text-slate-600">{routeNext.summary}</p>
        <MobileButton className="w-full" onClick={routeNext.onPress} size="lg" type="button"><Navigation aria-hidden="true" className="h-4 w-4" />{routeNext.label}</MobileButton>
      </div> : null}
      <div className="grid grid-cols-5 gap-1" aria-label="지도 목록 종류">
        <Link className="mobile-chip grid min-h-[44px] place-items-center whitespace-nowrap rounded-full text-xs font-bold" href="/mobile/today">정류장</Link>
        {([['new', '새 매장'], ['sales', '기존'], ['route', '가는 길'], ['reminder', '리마인드']] as const).map(([value, label]) => (
          <MobileChip className="min-w-0 justify-center whitespace-nowrap px-1 text-xs" key={value} onClick={() => onFilterChange(value)} selected={filter === value} type="button">{label}</MobileChip>
        ))}
      </div>
      {/* 12/26 Stitch 점검: 정렬·지역·업종·면적을 [필터] 한 줄 안으로 — 목록이 바로 보이게. */}
      <details className="group/filters mt-2 rounded-lg border" id="map-filters">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm">
          <SlidersHorizontal aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span className="font-semibold">필터</span>
          <span className="min-w-0 flex-1 truncate text-xs text-teal-700">{[sort === "near" ? "가까운 순" : "추천 순", scopeSummary, formatStoreAreaFilterLabel(areaFilter, areaUnit) === "면적" ? "" : formatStoreAreaFilterLabel(areaFilter, areaUnit)].filter(Boolean).join(" · ")}</span>
          <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 transition-transform group-open/filters:rotate-90" />
        </summary>
        <div className="space-y-3 border-t p-2">
          <div className="grid grid-cols-2 gap-2">
            <Button aria-pressed={sort === "near"} className="min-h-10 text-xs" size="touch" variant="outline" onClick={() => onSortChange("near")} type="button">가까운 순</Button>
            <Button aria-pressed={sort === "sales"} className="min-h-10 text-xs" size="touch" variant="outline" onClick={() => onSortChange("sales")} type="button">추천 순</Button>
          </div>
          {scopeFilters}
          <div><p className="mb-1 text-xs font-semibold text-slate-600">매장 면적</p><StoreAreaRangeFilter knownCount={knownAreaCount} onChange={onAreaFilterChange} onUnitChange={onAreaUnitChange} unit={areaUnit} value={areaFilter} /></div>
        </div>
      </details>
      <div className="mt-3 space-y-2">
        {items.slice(0, limit).map((item) => (
          <Button aria-current={item.id === selectedId ? "true" : undefined} className="w-full text-left" size="lg" variant="outline" key={item.id} onClick={() => onOpen(item.id)} type="button">
            <span className="block text-sm font-semibold">{item.name}</span>
            <span className="block truncate text-xs text-slate-500">{[item.address || "주소 확인 필요", formatStoreArea(item.storeAreaSqm, areaUnit)].filter(Boolean).join(" · ")}</span>
          </Button>
        ))}
      </div>
      {items.length > limit ? <Button className="mt-3 w-full" size="touch" variant="outline" onClick={() => setLimit((value) => value + 30)} type="button">더 보기</Button> : null}
      {!items.length ? <p className="mt-3 rounded-lg border border-dashed p-3 text-center text-xs text-slate-500">표시할 목록이 없습니다.</p> : null}
    </BottomSheet>
  );
}
