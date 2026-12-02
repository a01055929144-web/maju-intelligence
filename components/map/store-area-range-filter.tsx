"use client";

import { useState } from "react";
import {
  formatStoreAreaFilterLabel, pyeongToFilterSqm, SQUARE_METERS_PER_PYEONG, sliderStopToSqm, sqmToSliderStop,
  type StoreAreaFilter, type StoreAreaUnit
} from "@/domains/lead/store-area";

const UNIT_KEY = "maju:store-area-unit";

export function readStoredStoreAreaUnit(): StoreAreaUnit {
  try { return window.localStorage.getItem(UNIT_KEY) === "sqm" ? "sqm" : "pyeong"; } catch { return "pyeong"; }
}
function rememberUnit(unit: StoreAreaUnit) {
  try { window.localStorage.setItem(UNIT_KEY, unit); } catch { /* 저장소가 막혀도 화면은 그대로 동작 */ }
}

const TICKS = { pyeong: ["최소", "10평", "20평", "30평", "40평", "최대"], sqm: ["최소", "33㎡", "66㎡", "99㎡", "132㎡", "최대"] } as const;

/** 지도·리드 목록·모바일 지도가 같이 쓰는 면적 범위 필터(손잡이 2개 슬라이더, 평 ↔ ㎡ 전환은 보여주기만). */
export function StoreAreaRangeFilter({ value, onChange, knownCount, unit, onUnitChange }: {
  value: StoreAreaFilter; onChange: (next: StoreAreaFilter) => void; knownCount?: number; unit: StoreAreaUnit; onUnitChange: (next: StoreAreaUnit) => void;
}) {
  const [editing, setEditing] = useState(false);
  const minStop = sqmToSliderStop(value.minSqm, "min");
  const maxStop = sqmToSliderStop(value.maxSqm, "max");
  const lo = Math.min(minStop, Math.max(0, maxStop - 1));
  const hi = Math.max(maxStop, Math.min(5, minStop + 1));
  const commit = (nextMin: number, nextMax: number) => {
    const min = sliderStopToSqm(nextMin);
    const max = sliderStopToSqm(nextMax);
    onChange({ ...(min !== undefined ? { minSqm: min } : {}), ...(max !== undefined ? { maxSqm: max } : {}) });
  };
  const toUnit = (sqm: number | undefined) => (sqm === undefined ? "" : String(Math.round((unit === "pyeong" ? sqm / SQUARE_METERS_PER_PYEONG : sqm) * 10) / 10));
  const fromUnit = (raw: string): number | undefined => {
    const number = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(number) || number <= 0) return undefined;
    return unit === "pyeong" ? pyeongToFilterSqm(number) : Math.round(number * 100) / 100;
  };
  const nextUnit: StoreAreaUnit = unit === "pyeong" ? "sqm" : "pyeong";
  const thumb = "pointer-events-none absolute inset-0 h-11 w-full appearance-none bg-transparent [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-6 [&::-webkit-slider-thumb]:w-6 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-teal-700 [&::-webkit-slider-thumb]:shadow [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:h-6 [&::-moz-range-thumb]:w-6 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-teal-700";
  return (
    <div className="space-y-2" data-testid="store-area-range-filter">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-bold">면적</span>
        <button aria-label="면적 초기화" className="grid h-11 w-11 place-items-center rounded-md text-slate-500 hover:bg-slate-100" onClick={() => onChange({})} type="button">↻</button>
      </div>
      <div className="flex items-center gap-2">
        <strong className="text-sm text-teal-700" data-testid="store-area-range-label">{formatStoreAreaFilterLabel(value, unit)}</strong>
        <button aria-label="면적 직접 입력" aria-pressed={editing} className="grid h-11 w-11 place-items-center rounded-md text-slate-600 hover:bg-slate-100" onClick={() => setEditing((open) => !open)} type="button">✎</button>
        <button aria-label={`${nextUnit === "sqm" ? "㎡" : "평"}로 보기`} className="h-11 rounded-md border border-slate-300 px-3 text-sm font-bold text-slate-700" onClick={() => { onUnitChange(nextUnit); rememberUnit(nextUnit); }} type="button">{nextUnit === "sqm" ? "↻ ㎡" : "↻ 평"}</button>
      </div>
      {editing ? (
        <div className="flex items-center gap-2 text-sm">
          <input aria-label={`최소 면적(${unit === "pyeong" ? "평" : "㎡"})`} className="h-11 w-24 rounded-md border border-slate-300 px-2" inputMode="decimal" key={`min-${unit}-${value.minSqm ?? ""}`} defaultValue={toUnit(value.minSqm)} onBlur={(event) => onChange({ ...value, minSqm: fromUnit(event.target.value) })} placeholder="최소" />
          <span>~</span>
          <input aria-label={`최대 면적(${unit === "pyeong" ? "평" : "㎡"})`} className="h-11 w-24 rounded-md border border-slate-300 px-2" inputMode="decimal" key={`max-${unit}-${value.maxSqm ?? ""}`} defaultValue={toUnit(value.maxSqm)} onBlur={(event) => onChange({ ...value, maxSqm: fromUnit(event.target.value) })} placeholder="최대" />
        </div>
      ) : null}
      <div className="relative h-11 px-3">
        <div className="absolute inset-x-3 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-slate-200" />
        <div className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-emerald-500" style={{ left: `calc(0.75rem + (100% - 1.5rem) * ${lo / 5})`, width: `calc((100% - 1.5rem) * ${(hi - lo) / 5})` }} />
        <input aria-label="최소 면적" className={thumb} max={4} min={0} onChange={(event) => commit(Math.min(Number(event.target.value), hi - 1), hi)} step={1} type="range" value={lo} />
        <input aria-label="최대 면적" className={thumb} max={5} min={1} onChange={(event) => commit(lo, Math.max(Number(event.target.value), lo + 1))} step={1} type="range" value={hi} />
      </div>
      <div className="grid grid-cols-6 text-center text-[11px] font-semibold text-slate-500">{TICKS[unit].map((tick) => <span key={tick}>{tick}</span>)}</div>
      {knownCount !== undefined ? <p className="text-xs text-slate-400">면적 정보 있는 매장 {knownCount.toLocaleString()}곳 중</p> : null}
    </div>
  );
}
