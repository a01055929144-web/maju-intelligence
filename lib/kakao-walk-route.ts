import { isValidKoreanCoordinate } from "../domains/shared/korean-coordinate";
import type { GeoPoint, RoadPathResult } from "./tmap";

// 12/27 대표: 카카오맵 도보 경로 조회(2026-07-21 새로 열린 카카오맵 REST API). 화면 지도가 카카오맵이라 길이 지도와 딱 맞는다.
// GET https://dapi.kakao.com/v2/routing/walk · 경유지 5곳까지 · 거리 m · 시간 s. 키는 기존 KAKAO_REST_KEY(로컬 API와 같은 앱).
const KAKAO_WALK_URL = "https://dapi.kakao.com/v2/routing/walk";
const KAKAO_WALK_MAX_VIA = 5;

type KakaoWalkResponse = {
  status?: string;
  route?: {
    properties?: { totalDistance?: number; totalTime?: number };
    legs?: Array<{ steps?: Array<{ path?: { points?: unknown } }> }>;
  };
};

export function parseKakaoWalkResponse(body: KakaoWalkResponse): RoadPathResult | null {
  if (body?.status !== "OK" || !body.route) return null;
  const path: GeoPoint[] = [];
  for (const leg of body.route.legs ?? []) for (const step of leg.steps ?? []) {
    const points = step.path?.points;
    if (!Array.isArray(points)) continue;
    for (const pair of points as unknown[]) {
      if (!Array.isArray(pair)) continue;
      const lng = Number(pair[0]), lat = Number(pair[1]);
      if (!isValidKoreanCoordinate(lat, lng)) continue;
      const last = path[path.length - 1];
      if (!last || last.lat !== lat || last.lng !== lng) path.push({ lat, lng });
    }
  }
  if (path.length < 2) return null;
  return { distanceM: Math.round(Number(body.route.properties?.totalDistance) || 0), durationSec: Math.round(Number(body.route.properties?.totalTime) || 0), path };
}

/** 점 목록을 출발·경유 5·도착(7점)씩 끊어 카카오 도보 경로로 잇는다. 키 없음·한 구간 실패·시간 초과 → null. */
export async function requestKakaoWalkPath(points: readonly GeoPoint[], options: { deadlineMs?: number } = {}): Promise<RoadPathResult | null> {
  const key = process.env.KAKAO_REST_KEY;
  if (!key || points.length < 2) return null;
  const deadline = Date.now() + (options.deadlineMs ?? 4000);
  const chunks: GeoPoint[][] = [];
  for (let start = 0; start < points.length - 1; start += KAKAO_WALK_MAX_VIA + 1) chunks.push(points.slice(start, Math.min(points.length, start + KAKAO_WALK_MAX_VIA + 2)));
  const results = await Promise.all(chunks.map(async (chunk) => {
    const origin = chunk[0], destination = chunk[chunk.length - 1], via = chunk.slice(1, -1);
    const url = new URL(KAKAO_WALK_URL);
    url.searchParams.set("start_x", String(origin.lng)); url.searchParams.set("start_y", String(origin.lat));
    url.searchParams.set("end_x", String(destination.lng)); url.searchParams.set("end_y", String(destination.lat));
    if (via.length) { url.searchParams.set("via_x", via.map((point) => point.lng).join(",")); url.searchParams.set("via_y", via.map((point) => point.lat).join(",")); }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(500, deadline - Date.now()));
    try {
      const response = await fetch(url, { cache: "no-store", headers: { Authorization: `KakaoAK ${key}` }, signal: controller.signal });
      if (!response.ok) return null;
      return parseKakaoWalkResponse(await response.json() as KakaoWalkResponse);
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
