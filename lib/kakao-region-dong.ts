/**
 * 좌표 → 카카오 행정동(H) 이름(예: "고덕동"). 12/29 대표: 지도 동선·제휴 광고 지역을 동까지 나눈다.
 * 키가 없거나 못 찾으면 null.
 */
export async function lookupAdministrativeDong(lat: number, lng: number, fetcher: typeof fetch = fetch): Promise<string | null> {
  const key = process.env.KAKAO_REST_KEY?.trim();
  if (!key || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const url = new URL("https://dapi.kakao.com/v2/local/geo/coord2regioncode.json");
  url.searchParams.set("x", String(lng));
  url.searchParams.set("y", String(lat));
  try {
    let response = await fetcher(url, { headers: { Authorization: `KakaoAK ${key}` }, cache: "no-store", signal: AbortSignal.timeout(4_000) });
    // 12/29: 동시에 많이 부르면 카카오가 잠깐 거절(429) → 한 번만 쉬었다 다시.
    if (response.status === 429 || response.status >= 500) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      response = await fetcher(url, { headers: { Authorization: `KakaoAK ${key}` }, cache: "no-store", signal: AbortSignal.timeout(4_000) });
    }
    if (!response.ok) return null;
    const payload = await response.json() as { documents?: Array<{ region_type?: string; region_3depth_name?: string }> };
    const name = payload.documents?.find((item) => item.region_type === "H")?.region_3depth_name?.trim();
    return name && name.length >= 2 && name.length <= 60 ? name : null;
  } catch {
    return null;
  }
}
