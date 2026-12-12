export const SQUARE_METERS_PER_PYEONG = 3.3058;
export const MAX_REASONABLE_STORE_AREA_SQM = 100_000;

export type StoreAreaRange = "lte10" | "lte20" | "lte30" | "gte30" | "10to100";

export type StoreAreaSqmFilterBounds = {
  max?: number;
  min?: number;
};

export function pyeongBoundaryToStoredSqm(pyeong: number) {
  return Math.round(pyeong * SQUARE_METERS_PER_PYEONG * 100) / 100;
}

export function isStoreAreaRange(value: unknown): value is StoreAreaRange {
  return value === "lte10" || value === "lte20" || value === "lte30" || value === "gte30" || value === "10to100";
}

export function getStoreAreaSqmFilterBounds(range: StoreAreaRange): StoreAreaSqmFilterBounds {
  if (range === "lte10") return { max: pyeongBoundaryToStoredSqm(10) };
  if (range === "lte20") return { max: pyeongBoundaryToStoredSqm(20) };
  if (range === "lte30") return { max: pyeongBoundaryToStoredSqm(30) };
  if (range === "gte30") return { min: pyeongBoundaryToStoredSqm(30) };
  return { min: pyeongBoundaryToStoredSqm(10), max: pyeongBoundaryToStoredSqm(100) };
}

/**
 * PostgREST bulk INSERT는 모든 객체의 키 집합이 같아야 합니다. INSERT에서는 값이
 * 없어도 null 키를 만들고, 기존 행 PATCH에서는 원천에 값이 있을 때만 덮어씁니다.
 */
export function storeAreaWriteFields(
  storeAreaSqm: number | undefined,
  mode: "insert" | "update",
  enabled: boolean
): Record<string, number | null> {
  if (!enabled) return {};
  if (mode === "insert") return { store_area_sqm: storeAreaSqm ?? null };
  return storeAreaSqm === undefined ? {} : { store_area_sqm: storeAreaSqm };
}

export function mergePendingInsertStoreArea(
  currentStoreAreaSqm: unknown,
  incomingStoreAreaSqm: number | undefined
): number | null {
  return typeof currentStoreAreaSqm === "number" ? currentStoreAreaSqm : incomingStoreAreaSqm ?? null;
}

/**
 * 공공 인허가 원천의 소재지 면적은 ㎡ 단위로 취급합니다. 빈 문자열, 0/음수,
 * 숫자가 아닌 값과 명백한 이상치는 저장하지 않습니다.
 */
export function parseStoreAreaSqm(value: unknown): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const normalized = typeof value === "string" ? value.replaceAll(",", "").trim() : value;
  const area = typeof normalized === "number" ? normalized : Number(normalized);
  if (!Number.isFinite(area) || area <= 0 || area > MAX_REASONABLE_STORE_AREA_SQM) return undefined;
  return Math.round(area * 100) / 100;
}

export function squareMetersToPyeong(squareMeters: number | null | undefined): number | undefined {
  const area = parseStoreAreaSqm(squareMeters);
  return area === undefined ? undefined : Math.round((area / SQUARE_METERS_PER_PYEONG) * 10) / 10;
}

export function formatStoreAreaPyeong(squareMeters: number | null | undefined): string | undefined {
  const pyeong = squareMetersToPyeong(squareMeters);
  return pyeong === undefined ? undefined : `${pyeong.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}평`;
}

export function isStoreAreaInRange(squareMeters: number | null | undefined, range: StoreAreaRange): boolean {
  const area = parseStoreAreaSqm(squareMeters);
  if (area === undefined) return false;
  // DB numeric(12,2)와 같은 0.01㎡ 정밀도의 임계값을 사용합니다. 표시용 평 반올림은
  // 판정에 쓰지 않으며, 정확히 10평인 33.058㎡가 33.06㎡로 저장돼도 경계 안에 남습니다.
  const bounds = getStoreAreaSqmFilterBounds(range);
  return (bounds.min === undefined || area >= bounds.min) && (bounds.max === undefined || area <= bounds.max);
}

export const STORE_AREA_RANGE_OPTIONS: Array<{ label: string; value: StoreAreaRange }> = [
  { label: "10평 이하", value: "lte10" },
  { label: "20평 이하", value: "lte20" },
  { label: "30평 이하", value: "lte30" },
  { label: "30평 이상", value: "gte30" },
  { label: "10~100평", value: "10to100" }
];

// ── CC29-17: 매장 면적 범위 필터(최소~최대, 평 ↔ ㎡ 전환은 보여주기만) ──────────────────────────
// 저장은 ㎡(store_area_sqm). 경계는 최소·최대 모두 포함, 경계 ㎡는 pyeongBoundaryToStoredSqm. 판정에 반올림한 평 값은 쓰지 않는다.
export type StoreAreaFilter = { minSqm?: number; maxSqm?: number };
export type StoreAreaUnit = "pyeong" | "sqm";
export const STORE_AREA_SLIDER_TICKS_PYEONG = [10, 20, 30, 40] as const; // 눈금: 최소 · 10 · 20 · 30 · 40평 · 최대

export function hasStoreAreaFilter(filter: StoreAreaFilter | undefined): filter is StoreAreaFilter {
  return Boolean(filter) && (filter!.minSqm !== undefined || filter!.maxSqm !== undefined);
}

/** 면적이 없거나 0·이상치(미확인)면 범위를 골랐을 때 빠진다. 범위가 없으면 모두 보인다. */
export function matchesStoreAreaFilter(squareMeters: number | null | undefined, filter: StoreAreaFilter | undefined): boolean {
  if (!hasStoreAreaFilter(filter)) return true;
  const area = parseStoreAreaSqm(squareMeters);
  if (area === undefined) return false;
  return (filter.minSqm === undefined || area >= filter.minSqm) && (filter.maxSqm === undefined || area <= filter.maxSqm);
}

/** 평 값(직접 입력 포함)을 저장 ㎡ 경계로. */
export function pyeongToFilterSqm(pyeong: number): number {
  return pyeongBoundaryToStoredSqm(pyeong);
}

/** 옛 저장 필터·URL 값(lte10 등)을 새 범위로 읽는다. */
export function legacyStoreAreaRangeToFilter(range: StoreAreaRange): StoreAreaFilter {
  const bounds = getStoreAreaSqmFilterBounds(range);
  return { ...(bounds.min !== undefined ? { minSqm: bounds.min } : {}), ...(bounds.max !== undefined ? { maxSqm: bounds.max } : {}) };
}

function positiveNumber(raw: string | null | undefined): number | undefined {
  if (raw === null || raw === undefined || raw.trim() === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 && value <= MAX_REASONABLE_STORE_AREA_SQM ? Math.round(value * 100) / 100 : undefined;
}

/** API 쿼리: storeAreaMin/storeAreaMax(㎡), 옛 storeArea(lte10…)는 같은 범위로. 최소가 최대보다 크면 둘을 바꿔 읽는다. */
export function parseStoreAreaFilterParams(minRaw: string | null | undefined, maxRaw: string | null | undefined, legacyRaw?: string | null): StoreAreaFilter | undefined {
  let min = positiveNumber(minRaw), max = positiveNumber(maxRaw);
  if (min === undefined && max === undefined && isStoreAreaRange(legacyRaw)) return legacyStoreAreaRangeToFilter(legacyRaw);
  if (min !== undefined && max !== undefined && min > max) [min, max] = [max, min];
  if (min === undefined && max === undefined) return undefined;
  return { ...(min !== undefined ? { minSqm: min } : {}), ...(max !== undefined ? { maxSqm: max } : {}) };
}

function unitNumber(squareMeters: number, unit: StoreAreaUnit) {
  const value = unit === "pyeong" ? squareMeters / SQUARE_METERS_PER_PYEONG : squareMeters;
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/** 현재 범위 문구: `20평~` · `~30평` · `10~30평` · ㎡면 `66㎡~` · `33~99㎡`. 전체면 `면적`. */
export function formatStoreAreaFilterLabel(filter: StoreAreaFilter | undefined, unit: StoreAreaUnit): string {
  if (!hasStoreAreaFilter(filter)) return "면적";
  const suffix = unit === "pyeong" ? "평" : "㎡";
  const min = filter.minSqm !== undefined ? unitNumber(filter.minSqm, unit) : undefined;
  const max = filter.maxSqm !== undefined ? unitNumber(filter.maxSqm, unit) : undefined;
  if (min !== undefined && max !== undefined) return `${min}~${max}${suffix}`;
  return min !== undefined ? `${min}${suffix}~` : `~${max}${suffix}`;
}

/** 매장 카드·상세: `18평`(㎡ 단위면 `59㎡`). 면적이 없으면 undefined. */
export function formatStoreArea(squareMeters: number | null | undefined, unit: StoreAreaUnit = "pyeong"): string | undefined {
  const area = parseStoreAreaSqm(squareMeters);
  if (area === undefined) return undefined;
  return unit === "pyeong" ? `${Math.round(area / SQUARE_METERS_PER_PYEONG)}평` : `${Math.round(area)}㎡`;
}

/** 슬라이더 위치(0=최소, 1~4=10·20·30·40평, 5=최대) ↔ 경계 ㎡. 눈금 밖 값(직접 입력)은 가장 가까운 눈금으로 보여 준다. */
export function sliderStopToSqm(stop: number): number | undefined {
  return stop <= 0 || stop >= 5 ? undefined : pyeongBoundaryToStoredSqm(STORE_AREA_SLIDER_TICKS_PYEONG[stop - 1]);
}
export function sqmToSliderStop(squareMeters: number | undefined, edge: "min" | "max"): number {
  if (squareMeters === undefined) return edge === "min" ? 0 : 5;
  const pyeong = squareMeters / SQUARE_METERS_PER_PYEONG;
  const ticks = [...STORE_AREA_SLIDER_TICKS_PYEONG];
  let best = 0, distance = Infinity;
  ticks.forEach((tick, index) => { const d = Math.abs(tick - pyeong); if (d < distance) { distance = d; best = index + 1; } });
  return best;
}
