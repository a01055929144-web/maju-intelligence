import { isValidKoreanCoordinate } from "@/domains/shared/korean-coordinate";

// 12/26 대표: 지도는 보이는 범위 안의 리드만 받아 온다(전체를 받으면 DB 1,000줄 한도에 잘리고 무겁다).
// 지도가 멈출 때마다 범위를 받되, 조금 넓혀(가장자리 여유) 받아 두고 그 안에서 움직이면 다시 받지 않는다.

export type ViewportBounds = { neLat: number; neLng: number; swLat: number; swLng: number };

export type MapListPosition = { lat?: number | null; lng?: number | null; address?: string | null };

/** 서버가 여유분까지 받은 목록에서도 실제 화면의 경계선까지만 포함한다. */
export function scopeMapList<T>(
  rows: T[],
  bounds: ViewportBounds | null,
  position: (row: T) => MapListPosition | undefined,
  resolved?: ReadonlyMap<string, MapListPosition>
) {
  const inside: T[] = [];
  let pending = 0;
  for (const row of rows) {
    const saved = position(row);
    const point = saved?.address && !isValidKoreanCoordinate(saved.lat, saved.lng) ? resolved?.get(saved.address) : saved;
    const lat = point?.lat;
    const lng = point?.lng;
    if (typeof lng !== "number" || !isValidKoreanCoordinate(lat, lng)) {
      pending += 1;
    } else if (bounds && lat >= bounds.swLat && lat <= bounds.neLat && lng >= bounds.swLng && lng <= bounds.neLng) {
      inside.push(row);
    }
  }
  return { inside, pending, total: rows.length };
}

/** 가로·세로를 ratio만큼 넓힌 범위(소수 4자리, 약 10m). */
export function padViewportBounds(bounds: ViewportBounds, ratio = 0.3): ViewportBounds {
  const latPad = (bounds.neLat - bounds.swLat) * ratio;
  const lngPad = (bounds.neLng - bounds.swLng) * ratio;
  const round = (value: number) => Math.round(value * 10_000) / 10_000;
  return { neLat: round(bounds.neLat + latPad), neLng: round(bounds.neLng + lngPad), swLat: round(bounds.swLat - latPad), swLng: round(bounds.swLng - lngPad) };
}

export function viewportContains(outer: ViewportBounds, inner: ViewportBounds): boolean {
  return inner.swLat >= outer.swLat && inner.swLng >= outer.swLng && inner.neLat <= outer.neLat && inner.neLng <= outer.neLng;
}

/**
 * 다시 받아야 하나: 처음이거나, 보이는 범위가 지난번에 받은 범위 밖으로 나갔거나,
 * 지난번이 한도에 걸려 잘렸는데(truncated) 범위가 바뀐 경우(확대하면 더 자세히 받는다).
 */
export function shouldRefetchViewport(
  last: { bounds: ViewportBounds; truncated: boolean; viewport: ViewportBounds } | null,
  viewport: ViewportBounds
): boolean {
  if (!last) return true;
  if (!viewportContains(last.bounds, viewport)) return true;
  if (!last.truncated) return false;
  const same = (a: number, b: number) => Math.abs(a - b) < 1e-4;
  return !(same(last.viewport.neLat, viewport.neLat) && same(last.viewport.neLng, viewport.neLng) && same(last.viewport.swLat, viewport.swLat) && same(last.viewport.swLng, viewport.swLng));
}

/** 쿼리 문자열 bounds=swLat,swLng,neLat,neLng 를 읽는다. 한국 밖·뒤집힌 값은 무시. */
export function parseViewportBoundsParam(value: string | null | undefined): ViewportBounds | null {
  if (!value) return null;
  const parts = value.split(",").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) return null;
  const [swLat, swLng, neLat, neLng] = parts;
  if (swLat >= neLat || swLng >= neLng) return null;
  if (neLat < 32 || swLat > 40 || neLng < 123 || swLng > 133) return null;
  return { neLat, neLng, swLat, swLng };
}

export function formatViewportBoundsParam(bounds: ViewportBounds): string {
  return [bounds.swLat, bounds.swLng, bounds.neLat, bounds.neLng].join(",");
}
