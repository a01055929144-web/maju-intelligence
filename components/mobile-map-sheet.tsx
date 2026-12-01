"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BottomSheet } from "@/components/ui/mobile";
import type { SheetHeight } from "@/components/ui/mobile/bottom-sheet";

export type MobileMapSheetItem = {
  address?: string;
  id: string;
  kind: "new" | "sales" | "reminder";
  name: string;
};

export function MobileMapSheet({ filter, items, onFilterChange, onOpen, onSortChange, selectedId, sort }: {
  filter: "new" | "sales" | "reminder";
  items: readonly MobileMapSheetItem[];
  onFilterChange(value: "new" | "sales" | "reminder"): void;
  onOpen(id: string): void;
  onSortChange(value: "sales" | "near"): void;
  selectedId?: string;
  sort: "sales" | "near";
}) {
  const [height, setHeight] = useState<SheetHeight>("small");
  const [limit, setLimit] = useState(30);
  useEffect(() => {
    if (selectedId) setHeight("medium");
  }, [selectedId]);
  useEffect(() => setLimit(30), [filter, sort]);
  return (
    <BottomSheet aboveBottomNav height={height} mode="docked" onHeightChange={setHeight} title="지도 목록">
      <div className="grid grid-cols-4 gap-1" aria-label="지도 목록 종류">
        <Link className="grid min-h-10 place-items-center rounded-lg border text-xs font-semibold" href="/mobile/today">정류장</Link>
        {([['new', '신규'], ['sales', '영업'], ['reminder', '리마인드']] as const).map(([value, label]) => (
          <button aria-pressed={filter === value} className={`min-h-10 rounded-lg text-xs font-semibold ${filter === value ? "mobile-primary-action" : "border"}`} key={value} onClick={() => onFilterChange(value)} type="button">{label}</button>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button aria-pressed={sort === "near"} className="min-h-10 rounded-lg border text-xs font-semibold" onClick={() => onSortChange("near")} type="button">가까운 순</button>
        <button aria-pressed={sort === "sales"} className="min-h-10 rounded-lg border text-xs font-semibold" onClick={() => onSortChange("sales")} type="button">추천 순</button>
      </div>
      <div className="mt-3 space-y-2">
        {items.slice(0, limit).map((item) => (
          <button aria-current={item.id === selectedId ? "true" : undefined} className="min-h-14 w-full rounded-lg border px-3 text-left" key={item.id} onClick={() => onOpen(item.id)} type="button">
            <span className="block text-sm font-semibold">{item.name}</span>
            <span className="block truncate text-xs text-slate-500">{item.address || "주소 확인 필요"}</span>
          </button>
        ))}
      </div>
      {items.length > limit ? <button className="mt-3 min-h-11 w-full rounded-lg border text-sm font-semibold" onClick={() => setLimit((value) => value + 30)} type="button">더 보기</button> : null}
      {!items.length ? <p className="mt-3 rounded-lg border border-dashed p-3 text-center text-xs text-slate-500">표시할 목록이 없습니다.</p> : null}
    </BottomSheet>
  );
}
