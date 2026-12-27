import { afterEach, describe, expect, it, vi } from "vitest";
import { parsePedestrianResponse, requestPedestrianRoadPath } from "../lib/tmap";

const line = (coords: number[][], total?: { totalDistance: number; totalTime: number }) => ({
  features: [
    { geometry: { coordinates: coords[0], type: "Point" }, properties: total },
    { geometry: { coordinates: coords, type: "LineString" }, properties: {} }
  ]
});

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("12/27 진짜 길 동선 (TMAP 보행자)", () => {
  it("선 좌표를 위도·경도로 바꾸고 한국 밖·겹친 점은 뺀다", () => {
    const parsed = parsePedestrianResponse(line([[127.0, 37.5], [127.0, 37.5], [127.001, 37.501], [1, 12]], { totalDistance: 180, totalTime: 150 }));
    expect(parsed).toEqual({ distanceM: 180, durationSec: 150, path: [{ lat: 37.5, lng: 127.0 }, { lat: 37.501, lng: 127.001 }] });
    expect(parsePedestrianResponse({ features: [] })).toBeNull();
  });
  it("경유지 5곳씩 끊어 부르고 구간을 잇는다", async () => {
    vi.stubEnv("TMAP_API_KEY", "test-key");
    const bodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: unknown, init: { body: string }) => {
      const body = JSON.parse(init.body) as Record<string, number | string>;
      bodies.push(body);
      return new Response(JSON.stringify(line([[Number(body.startX), Number(body.startY)], [Number(body.endX), Number(body.endY)]], { totalDistance: 100, totalTime: 60 })));
    }));
    const points = Array.from({ length: 11 }, (_, i) => ({ lat: 37.5 + i * 0.001, lng: 127.0 }));
    const result = await requestPedestrianRoadPath(points);
    expect(bodies).toHaveLength(2);
    expect(String(bodies[0].passList).split("_")).toHaveLength(5);
    expect(result?.distanceM).toBe(200);
    expect(result?.path[0]).toEqual({ lat: 37.5, lng: 127.0 });
    expect(result?.path.at(-1)).toEqual({ lat: 37.51, lng: 127.0 });
  });
  it("키가 없거나 한 구간이 실패하면 null(화면은 직선)", async () => {
    vi.stubEnv("TMAP_API_KEY", "");
    expect(await requestPedestrianRoadPath([{ lat: 37.5, lng: 127 }, { lat: 37.51, lng: 127 }])).toBeNull();
    vi.stubEnv("TMAP_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 500 })));
    expect(await requestPedestrianRoadPath([{ lat: 37.5, lng: 127 }, { lat: 37.51, lng: 127 }])).toBeNull();
  });
});
