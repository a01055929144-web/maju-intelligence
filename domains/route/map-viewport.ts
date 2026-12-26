import { isValidKoreanCoordinate } from "@/domains/shared/korean-coordinate";

export type MapViewportBounds = {
  readonly east: number;
  readonly north: number;
  readonly south: number;
  readonly west: number;
};

export type MapMarkerPosition = {
  readonly id: string;
  readonly lat: number;
  readonly lng: number;
};

export type MapViewportSnapshot = {
  readonly bounds: MapViewportBounds;
  readonly positions: ReadonlyArray<MapMarkerPosition>;
};

export function isPointInMapViewport(
  point: { readonly lat?: unknown; readonly lng?: unknown } | null | undefined,
  bounds: MapViewportBounds | null | undefined
): boolean {
  if (!bounds || !isValidKoreanCoordinate(point?.lat, point?.lng)) return false;
  const lng = Number(point.lng);
  return point.lat >= bounds.south && point.lat <= bounds.north && lng >= bounds.west && lng <= bounds.east;
}
