import { isValidKoreanCoordinate } from "../domains/shared/korean-coordinate";
export type GeoPoint = {
  lat: number;
  lng: number;
};

export type RouteDistanceResult = {
  originAddress: string;
  destinationAddress: string;
  originPoint: GeoPoint | null;
  destinationPoint: GeoPoint | null;
  distanceKm: number;
  durationMinutes: number;
  provider: "tmap" | "estimated";
  routeGeometry: unknown;
  rawResponse: unknown;
};

type TmapGeoResponse = {
  coordinateInfo?: {
    coordinate?: Array<{
      lat?: string;
      lon?: string;
      newLat?: string;
      newLon?: string;
    }>;
  };
};

type TmapRouteResponse = {
  features?: Array<{
    geometry?: unknown;
    properties?: {
      totalDistance?: number;
      totalTime?: number;
    };
  }>;
};

const TMAP_BASE_URL = "https://apis.openapi.sk.com/tmap";

/**
 * Resolves a single address to a geo point, reusing the same lat/lng-in-text shortcut and
 * Tmap geocoder used internally by calculateRouteDistance. Callers that need to resolve the
 * same address across many pairwise legs (e.g. route sequencing) should call this once per
 * unique address and pass the result into calculateRouteDistance to avoid re-geocoding.
 */
export async function resolveAddressPoint(address: string): Promise<GeoPoint | null> {
  const normalized = address.trim();
  if (!normalized) return null;

  const fromText = parseGeoPointFromText(normalized);
  if (fromText) return fromText;

  const appKey = process.env.TMAP_API_KEY;
  if (!appKey || appKey === "replace-with-tmap-api-key") return null;

  try {
    return await geocodeTmapAddress(normalized, appKey);
  } catch {
    return null;
  }
}

/** Great-circle distance in kilometers between two geo points. Used for cheap, local pre-filtering. */
export function haversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  const earthRadiusKm = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return roundToOneDecimal(earthRadiusKm * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}

export async function calculateRouteDistance(
  originAddress: string,
  destinationAddress: string,
  precomputedPoints?: { originPoint?: GeoPoint | null; destinationPoint?: GeoPoint | null }
): Promise<RouteDistanceResult> {
  const normalizedOrigin = originAddress.trim();
  const normalizedDestination = destinationAddress.trim();
  const appKey = process.env.TMAP_API_KEY;

  if (!normalizedOrigin || !normalizedDestination) {
    throw new Error("출발지와 목적지 주소가 필요합니다.");
  }

  if (!appKey || appKey === "replace-with-tmap-api-key") {
    return estimateRouteDistance(normalizedOrigin, normalizedDestination);
  }

  try {
    const [originPoint, destinationPoint] = await Promise.all([
      precomputedPoints?.originPoint !== undefined
        ? precomputedPoints.originPoint
        : parseGeoPointFromText(normalizedOrigin) || geocodeTmapAddress(normalizedOrigin, appKey),
      precomputedPoints?.destinationPoint !== undefined
        ? precomputedPoints.destinationPoint
        : parseGeoPointFromText(normalizedDestination) || geocodeTmapAddress(normalizedDestination, appKey)
    ]);

    if (!originPoint || !destinationPoint) {
      return estimateRouteDistance(normalizedOrigin, normalizedDestination);
    }

    const route = await requestTmapCarRoute(originPoint, destinationPoint, appKey);
    const summary = route.features?.find((feature) => feature.properties?.totalDistance || feature.properties?.totalTime)?.properties;
    const distanceKm = roundToOneDecimal(Number(summary?.totalDistance || 0) / 1000);
    const durationMinutes = Math.max(1, Math.round(Number(summary?.totalTime || 0) / 60));

    if (!distanceKm || !durationMinutes) {
      return estimateRouteDistance(normalizedOrigin, normalizedDestination);
    }

    return {
      originAddress: normalizedOrigin,
      destinationAddress: normalizedDestination,
      originPoint,
      destinationPoint,
      distanceKm,
      durationMinutes,
      provider: "tmap",
      routeGeometry: route.features?.map((feature) => feature.geometry).filter(Boolean) || null,
      rawResponse: route
    };
  } catch {
    return estimateRouteDistance(normalizedOrigin, normalizedDestination);
  }
}

// 12/27: 예전엔 주소 안 아무 "숫자, 숫자"나 좌표로 읽었다("신촌로9길 12, 1층" → 위도 12·경도 1).
// 그 값이 리드 좌표로 저장돼 지도가 엉뚱한 곳으로 갔다. 이제 글 전체가 좌표 한 쌍이고 한국 안일 때만 좌표로 본다.
export function parseGeoPointFromText(value: string): GeoPoint | null {
  const coordinateMatch = value.trim().match(/^\(?\s*(-?\d{1,3}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*\)?$/);
  if (!coordinateMatch) return null;

  const first = Number(coordinateMatch[1]);
  const second = Number(coordinateMatch[2]);
  if (!Number.isFinite(first) || !Number.isFinite(second)) return null;

  const lat = Math.abs(first) <= 90 ? first : second;
  const lng = Math.abs(first) <= 90 ? second : first;
  if (!isValidKoreanCoordinate(lat, lng)) return null;

  return { lat, lng };
}

async function geocodeTmapAddress(address: string, appKey: string): Promise<GeoPoint | null> {
  const url = new URL(`${TMAP_BASE_URL}/geo/fullAddrGeo`);
  url.searchParams.set("version", "1");
  url.searchParams.set("format", "json");
  url.searchParams.set("coordType", "WGS84GEO");
  url.searchParams.set("fullAddr", address);

  const response = await fetch(url, {
    headers: { appKey },
    cache: "no-store"
  });

  if (!response.ok) return null;

  const payload = (await response.json()) as TmapGeoResponse;
  const coordinate = payload.coordinateInfo?.coordinate?.[0];
  const lat = Number(coordinate?.newLat || coordinate?.lat);
  const lng = Number(coordinate?.newLon || coordinate?.lon);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

async function requestTmapCarRoute(origin: GeoPoint, destination: GeoPoint, appKey: string): Promise<TmapRouteResponse> {
  const url = new URL(`${TMAP_BASE_URL}/routes`);
  url.searchParams.set("version", "1");
  url.searchParams.set("format", "json");

  const response = await fetch(url, {
    method: "POST",
    headers: {
      appKey,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      endX: destination.lng,
      endY: destination.lat,
      reqCoordType: "WGS84GEO",
      resCoordType: "WGS84GEO",
      searchOption: "0",
      startX: origin.lng,
      startY: origin.lat,
      trafficInfo: "Y"
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`Tmap route request failed: ${response.status}`);
  }

  return (await response.json()) as TmapRouteResponse;
}

function estimateRouteDistance(originAddress: string, destinationAddress: string): RouteDistanceResult {
  const seed = hashText(`${originAddress}-${destinationAddress}`);
  const distanceKm = roundToOneDecimal(8 + (seed % 280) / 10);
  const durationMinutes = Math.max(12, Math.round(distanceKm * 2.1 + (seed % 9)));

  return {
    originAddress,
    destinationAddress,
    originPoint: null,
    destinationPoint: null,
    distanceKm,
    durationMinutes,
    provider: "estimated",
    routeGeometry: null,
    rawResponse: {
      reason: "TMAP_API_KEY is missing or Tmap request failed. Deterministic operational estimate was used."
    }
  };
}

function hashText(value: string) {
  return Array.from(value).reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) % 100000, 7);
}

function roundToOneDecimal(value: number) {
  return Math.round(value * 10) / 10;
}

// ---- 12/27 대표: "직선 말고 진짜 길대로" — 방문 동선을 TMAP 보행자 길찾기로 그린다. ----
export type RoadPathResult = { path: GeoPoint[]; distanceM: number; durationSec: number };
const TMAP_PEDESTRIAN_MAX_PASS = 5; // 보행자 길찾기는 경유지 5곳까지(출발·도착 별도).

type TmapPedestrianResponse = {
  features?: Array<{ geometry?: { type?: string; coordinates?: unknown }; properties?: { totalDistance?: number; totalTime?: number } }>;
};

/** 점 목록(출발 → 1 → 2 …)을 6~7점씩 끊어 TMAP 보행자 길찾기로 잇는다. 키가 없거나 한 구간이라도 실패하면 null(화면은 직선으로). */
export async function requestPedestrianRoadPath(points: readonly GeoPoint[], options: { deadlineMs?: number } = {}): Promise<RoadPathResult | null> {
  const appKey = process.env.TMAP_API_KEY;
  if (!appKey || appKey === "replace-with-tmap-api-key" || points.length < 2) return null;
  const deadline = Date.now() + (options.deadlineMs ?? 7000);
  const chunks: GeoPoint[][] = [];
  for (let start = 0; start < points.length - 1; start += TMAP_PEDESTRIAN_MAX_PASS + 1) {
    chunks.push(points.slice(start, Math.min(points.length, start + TMAP_PEDESTRIAN_MAX_PASS + 2)));
  }
  const results = await Promise.all(chunks.map(async (chunk) => {
    const origin = chunk[0], destination = chunk[chunk.length - 1], pass = chunk.slice(1, -1);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(500, deadline - Date.now()));
    try {
      const url = new URL(`${TMAP_BASE_URL}/routes/pedestrian`);
      url.searchParams.set("version", "1");
      url.searchParams.set("format", "json");
      const response = await fetch(url, {
        body: JSON.stringify({
          endName: "도착", endX: destination.lng, endY: destination.lat,
          ...(pass.length ? { passList: pass.map((point) => `${point.lng},${point.lat}`).join("_") } : {}),
          reqCoordType: "WGS84GEO", resCoordType: "WGS84GEO", searchOption: "0",
          startName: "출발", startX: origin.lng, startY: origin.lat
        }),
        cache: "no-store",
        headers: { appKey, "Content-Type": "application/json" },
        method: "POST",
        signal: controller.signal
      });
      if (!response.ok) return null;
      return parsePedestrianResponse(await response.json() as TmapPedestrianResponse);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }));
  if (results.some((result) => !result)) return null;
  return results.reduce<RoadPathResult>((sum, result) => ({
    distanceM: sum.distanceM + result!.distanceM,
    durationSec: sum.durationSec + result!.durationSec,
    path: [...sum.path, ...result!.path]
  }), { distanceM: 0, durationSec: 0, path: [] });
}

export function parsePedestrianResponse(body: TmapPedestrianResponse): RoadPathResult | null {
  const features = Array.isArray(body?.features) ? body.features : [];
  const summary = features.find((feature) => feature.properties?.totalDistance !== undefined)?.properties;
  const path: GeoPoint[] = [];
  for (const feature of features) {
    if (feature.geometry?.type !== "LineString" || !Array.isArray(feature.geometry.coordinates)) continue;
    for (const pair of feature.geometry.coordinates as unknown[]) {
      if (!Array.isArray(pair)) continue;
      const lng = Number(pair[0]), lat = Number(pair[1]);
      if (!isValidKoreanCoordinate(lat, lng)) continue;
      const last = path[path.length - 1];
      if (!last || last.lat !== lat || last.lng !== lng) path.push({ lat, lng });
    }
  }
  if (path.length < 2) return null;
  return { distanceM: Math.round(Number(summary?.totalDistance) || 0), durationSec: Math.round(Number(summary?.totalTime) || 0), path };
}

const TMAP_CAR_MAX_PASS = 5;

/** 12/27 [가는 길] 차: TMAP 자동차 길찾기로 점 목록(출발 → 1 → 2 …)을 잇는다. 경유지 5곳씩 끊어 부르고, 하나라도 실패하면 null. */
export async function requestCarRoadPath(points: readonly GeoPoint[], options: { deadlineMs?: number } = {}): Promise<RoadPathResult | null> {
  const appKey = process.env.TMAP_API_KEY;
  if (!appKey || appKey === "replace-with-tmap-api-key" || points.length < 2) return null;
  const deadline = Date.now() + (options.deadlineMs ?? 7000);
  const chunks: GeoPoint[][] = [];
  for (let start = 0; start < points.length - 1; start += TMAP_CAR_MAX_PASS + 1) chunks.push(points.slice(start, Math.min(points.length, start + TMAP_CAR_MAX_PASS + 2)));
  const results = await Promise.all(chunks.map(async (chunk) => {
    const origin = chunk[0], destination = chunk[chunk.length - 1], pass = chunk.slice(1, -1);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(500, deadline - Date.now()));
    try {
      const url = new URL(`${TMAP_BASE_URL}/routes`);
      url.searchParams.set("version", "1");
      url.searchParams.set("format", "json");
      const response = await fetch(url, {
        body: JSON.stringify({
          endX: destination.lng, endY: destination.lat,
          ...(pass.length ? { passList: pass.map((point) => `${point.lng},${point.lat}`).join("_") } : {}),
          reqCoordType: "WGS84GEO", resCoordType: "WGS84GEO", searchOption: "0", startX: origin.lng, startY: origin.lat, trafficInfo: "N"
        }),
        cache: "no-store",
        headers: { appKey, "Content-Type": "application/json" },
        method: "POST",
        signal: controller.signal
      });
      if (!response.ok) return null;
      return parsePedestrianResponse(await response.json() as TmapPedestrianResponse);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }));
  if (results.some((result) => !result)) return null;
  return results.reduce<RoadPathResult>((sum, result) => ({
    distanceM: sum.distanceM + result!.distanceM, durationSec: sum.durationSec + result!.durationSec, path: [...sum.path, ...result!.path]
  }), { distanceM: 0, durationSec: 0, path: [] });
}
