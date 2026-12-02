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

// ── CC29-17: 매장 규모 기준 하나(평 + ㎡) ───────────────────────────────────────────────
// 저장은 그대로 ㎡(store_area_sqm). 경계는 "아래 포함 · 위 미포함", 경계 ㎡는 pyeongBoundaryToStoredSqm 그대로.
export const STORE_AREA_SIZE_CLASSES = [
  { value: "xs", name: "초소형", fromPyeong: 0, toPyeong: 10 },
  { value: "s", name: "소형", fromPyeong: 10, toPyeong: 20 },
  { value: "m", name: "중형", fromPyeong: 20, toPyeong: 30 },
  { value: "ml", name: "중대형", fromPyeong: 30, toPyeong: 50 },
  { value: "l", name: "대형", fromPyeong: 50, toPyeong: 100 },
  { value: "xl", name: "초대형", fromPyeong: 100, toPyeong: null }
] as const;

export type StoreAreaSizeClass = (typeof STORE_AREA_SIZE_CLASSES)[number]["value"] | "unknown";
const SIZE_CLASS_VALUES = STORE_AREA_SIZE_CLASSES.map((item) => item.value) as string[];

export function isStoreAreaSizeClass(value: unknown): value is Exclude<StoreAreaSizeClass, "unknown"> {
  return typeof value === "string" && SIZE_CLASS_VALUES.includes(value);
}

/** 규모 구간의 ㎡ 경계(min 포함, max 미포함). */
export function getStoreAreaSizeClassBounds(value: Exclude<StoreAreaSizeClass, "unknown">): { min?: number; max?: number } {
  const item = STORE_AREA_SIZE_CLASSES.find((entry) => entry.value === value)!;
  return {
    ...(item.fromPyeong > 0 ? { min: pyeongBoundaryToStoredSqm(item.fromPyeong) } : {}),
    ...(item.toPyeong !== null ? { max: pyeongBoundaryToStoredSqm(item.toPyeong) } : {})
  };
}

/** 면적이 없거나 0·이상치면 unknown(면적 미확인). 판정에는 반올림한 평 값을 쓰지 않는다. */
export function classifyStoreArea(squareMeters: number | null | undefined): StoreAreaSizeClass {
  const area = parseStoreAreaSqm(squareMeters);
  if (area === undefined) return "unknown";
  for (const item of STORE_AREA_SIZE_CLASSES) {
    const bounds = getStoreAreaSizeClassBounds(item.value);
    if ((bounds.min === undefined || area >= bounds.min) && (bounds.max === undefined || area < bounds.max)) return item.value;
  }
  return "unknown";
}

/** 칩·선택지 문구: "소형 · 10~20평 (33~66㎡)". */
export function formatStoreAreaSizeClass(value: Exclude<StoreAreaSizeClass, "unknown">): string {
  const item = STORE_AREA_SIZE_CLASSES.find((entry) => entry.value === value)!;
  const sqm = (pyeong: number) => Math.round(pyeong * SQUARE_METERS_PER_PYEONG);
  const pyeong = item.fromPyeong === 0 ? `${item.toPyeong}평 미만` : item.toPyeong === null ? `${item.fromPyeong}평 이상` : `${item.fromPyeong}~${item.toPyeong}평`;
  const meters = item.fromPyeong === 0 ? `${sqm(item.toPyeong!)}㎡ 미만` : item.toPyeong === null ? `${sqm(item.fromPyeong)}㎡ 이상` : `${sqm(item.fromPyeong)}~${sqm(item.toPyeong)}㎡`;
  return `${item.name} · ${pyeong} (${meters})`;
}

/** 매장 카드·상세: "규모 18평 (59.5㎡)" — 평은 정수 반올림, ㎡는 소수 1자리. 면적이 없으면 undefined. */
export function formatStoreArea(squareMeters: number | null | undefined): string | undefined {
  const area = parseStoreAreaSqm(squareMeters);
  if (area === undefined) return undefined;
  return `규모 ${Math.round(area / SQUARE_METERS_PER_PYEONG)}평 (${area.toFixed(1)}㎡)`;
}

/** 옛 지도 필터 값(저장된 필터·URL)을 새 구간 목록으로 읽는다. */
export function legacyStoreAreaRangeToClasses(range: StoreAreaRange): Array<Exclude<StoreAreaSizeClass, "unknown">> {
  if (range === "lte10") return ["xs"];
  if (range === "lte20") return ["xs", "s"];
  if (range === "lte30") return ["xs", "s", "m"];
  if (range === "gte30") return ["ml", "l", "xl"];
  return ["s", "m", "ml", "l"];
}

/** "xs,s,lte20" 같은 쉼표 목록(새 값 + 옛 값 섞여도 됨)을 새 구간 목록으로. 모르는 값은 버린다. */
export function parseStoreAreaClassList(raw: unknown): Array<Exclude<StoreAreaSizeClass, "unknown">> {
  if (typeof raw !== "string") return [];
  const picked = new Set<Exclude<StoreAreaSizeClass, "unknown">>();
  for (const token of raw.split(",").map((item) => item.trim()).filter(Boolean)) {
    if (isStoreAreaSizeClass(token)) picked.add(token);
    else if (isStoreAreaRange(token)) legacyStoreAreaRangeToClasses(token).forEach((item) => picked.add(item));
  }
  return STORE_AREA_SIZE_CLASSES.map((item) => item.value).filter((value) => picked.has(value));
}

/** 선택한 구간 중 하나라도 맞으면 true(여러 개 선택 = 합집합). 면적 미확인은 구간을 고르면 걸러진다. */
export function isStoreAreaInClasses(squareMeters: number | null | undefined, classes: ReadonlyArray<Exclude<StoreAreaSizeClass, "unknown">>): boolean {
  if (!classes.length) return true;
  const value = classifyStoreArea(squareMeters);
  return value !== "unknown" && classes.includes(value);
}
