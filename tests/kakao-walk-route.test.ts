import { afterEach, describe, expect, it, vi } from "vitest";
import { parseKakaoWalkResponse, requestKakaoWalkPath } from "../lib/kakao-walk-route";

const ok = (points: number[][], total = { totalDistance: 120, totalTime: 90 }) => ({ route: { legs: [{ steps: [{ path: { points } }] }], properties: total }, status: "OK" });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("12/27 카카오맵 도보 경로", () => {
  it("steps.path.points를 위도·경도로, OK가 아니면 null", () => {
    expect(parseKakaoWalkResponse(ok([[127.0, 37.5], [127.001, 37.501], [1, 12]]))).toEqual({ distanceM: 120, durationSec: 90, path: [{ lat: 37.5, lng: 127.0 }, { lat: 37.501, lng: 127.001 }] });
    expect(parseKakaoWalkResponse({ status: "TOO_FAR_AWAY" })).toBeNull();
  });
  it("경유지 5곳씩 GET으로 나눠 부르고 KakaoAK 키를 쓴다", async () => {
    vi.stubEnv("KAKAO_REST_KEY", "test-rest-key");
    const urls: URL[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: URL, init: { headers: Record<string, string> }) => {
      urls.push(url);
      expect(init.headers.Authorization).toBe("KakaoAK test-rest-key");
      return new Response(JSON.stringify(ok([[Number(url.searchParams.get("start_x")), Number(url.searchParams.get("start_y"))], [Number(url.searchParams.get("end_x")), Number(url.searchParams.get("end_y"))]])));
    }));
    const result = await requestKakaoWalkPath(Array.from({ length: 9 }, (_, i) => ({ lat: 37.5 + i * 0.001, lng: 127.0 })));
    expect(urls).toHaveLength(2);
    expect(urls[0].searchParams.get("via_x")?.split(",")).toHaveLength(5);
    expect(result?.distanceM).toBe(240);
  });
  it("키가 없거나 실패하면 null(서버가 TMAP으로 넘어간다)", async () => {
    vi.stubEnv("KAKAO_REST_KEY", "");
    expect(await requestKakaoWalkPath([{ lat: 37.5, lng: 127 }, { lat: 37.51, lng: 127 }])).toBeNull();
    vi.stubEnv("KAKAO_REST_KEY", "k");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 429 })));
    expect(await requestKakaoWalkPath([{ lat: 37.5, lng: 127 }, { lat: 37.51, lng: 127 }])).toBeNull();
  });
});
