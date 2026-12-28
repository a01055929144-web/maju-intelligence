import { afterEach, describe, expect, it, vi } from "vitest";
import { lookupAdministrativeDong } from "../lib/kakao-region-dong";

const ok = (documents: unknown[]) => (async () => new Response(JSON.stringify({ documents }), { status: 200 })) as unknown as typeof fetch;

describe("lookupAdministrativeDong", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  it("행정동(H) 이름을 고른다", async () => {
    vi.stubEnv("KAKAO_REST_KEY", "test-key");
    const dong = await lookupAdministrativeDong(37.0, 127.0, ok([
      { region_type: "B", region_3depth_name: "법정동" },
      { region_type: "H", region_3depth_name: "합성행정동" }
    ]));
    expect(dong).toBe("합성행정동");
  });
  it("키가 없거나 실패하면 null", async () => {
    vi.stubEnv("KAKAO_REST_KEY", "");
    expect(await lookupAdministrativeDong(37, 127, ok([{ region_type: "H", region_3depth_name: "합성동" }]))).toBeNull();
    vi.stubEnv("KAKAO_REST_KEY", "test-key");
    const fail = (async () => new Response("x", { status: 500 })) as unknown as typeof fetch;
    expect(await lookupAdministrativeDong(37, 127, fail)).toBeNull();
    expect(await lookupAdministrativeDong(Number.NaN, 127, ok([]))).toBeNull();
  });
});
