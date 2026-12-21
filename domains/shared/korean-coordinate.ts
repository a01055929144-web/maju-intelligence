/** 한국 지도에 표시할 수 있는 유한한 WGS84 좌표인지 판정합니다. 경계값은 포함합니다. */
export function isValidKoreanCoordinate(lat: unknown, lng: unknown): lat is number {
  return typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng)
    && lat >= 33 && lat <= 39 && lng >= 124 && lng <= 132;
}
