import { haversineMeters } from "../route/distance";

// 현장 위치 인증(CC29-16 규칙, 배송 완료에도 같은 규칙): 매장 좌표에서 반경 안일 때만 "인증됨".
// 위치가 부정확하거나 권한이 없거나 매장 좌표가 없으면 막지 않는다(unknown) — 지하·골목에서 일을 못 하게 되는 것을 막기 위해.
export const GEOFENCE_RADIUS_OPTIONS = [300, 500, 1000] as const;
export const DEFAULT_GEOFENCE_RADIUS_M = 500;
export const MAX_ACCEPTABLE_ACCURACY_M = 200;

export type GeoPoint = { lat: number; lng: number };
export type GeofenceResult =
  | { status: "inside"; distanceMeters: number }
  | { status: "outside"; distanceMeters: number }
  | { status: "unknown"; reason: "no_store_coordinate" | "no_position" | "inaccurate" };

export function evaluateGeofence(input: { position?: (GeoPoint & { accuracyMeters?: number }) | null; store?: Partial<GeoPoint> | null; radiusMeters?: number }): GeofenceResult {
  const { position, store } = input;
  if (!store || !Number.isFinite(store.lat) || !Number.isFinite(store.lng)) return { status: "unknown", reason: "no_store_coordinate" };
  if (!position || !Number.isFinite(position.lat) || !Number.isFinite(position.lng)) return { status: "unknown", reason: "no_position" };
  if (position.accuracyMeters !== undefined && position.accuracyMeters > MAX_ACCEPTABLE_ACCURACY_M) return { status: "unknown", reason: "inaccurate" };
  const radius = GEOFENCE_RADIUS_OPTIONS.includes(input.radiusMeters as 300 | 500 | 1000) ? input.radiusMeters! : DEFAULT_GEOFENCE_RADIUS_M;
  const distanceMeters = Math.round(haversineMeters(position.lat, position.lng, store.lat as number, store.lng as number));
  return { status: distanceMeters <= radius ? "inside" : "outside", distanceMeters };
}

/** [저장]/[인증] 버튼: 반경 밖일 때만 막는다. 알 수 없으면 저장은 되고 고객사 화면에 "위치 확인 필요"가 뜬다. */
export const geofenceAllowsSave = (result: GeofenceResult) => result.status !== "outside";
export const geofenceNeedsReview = (result: GeofenceResult) => result.status === "unknown";

export function deliveryLocationNeedsReview(memo?: string | null) {
  return (memo || "").split(/\r?\n/).some((line) => line.trim() === "위치 확인 필요");
}
