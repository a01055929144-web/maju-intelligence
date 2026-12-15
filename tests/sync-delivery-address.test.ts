import { afterEach, expect, test, vi } from "vitest";
import { syncDeliveryBaseAddress } from "../lib/customers/sync-delivery-address";

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

test("주소를 고치면 배송 기본 주소가 있는 거래처만 같은 주소로 맞춘다", async () => {
  vi.stubEnv("SUPABASE_URL", "https://example.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify([{ id: "c1" }]), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  const result = await syncDeliveryBaseAddress("company-1", "c1", " 서울 마포구 합성로 9 ");
  expect(result).toBe("synced");
  expect(calls[0].init?.method).toBe("PATCH");
  expect(calls[0].url).toContain("delivery_base_address=not.is.null");
  expect(decodeURIComponent(calls[0].url)).toContain("delivery_base_address=neq.서울 마포구 합성로 9");
  expect(JSON.parse(String(calls[0].init?.body))).toEqual({ delivery_base_address: "서울 마포구 합성로 9" });
});

test("빈 주소·임시 거래처는 건너뛴다", async () => {
  const fetchSpy = vi.spyOn(globalThis, "fetch");
  expect(await syncDeliveryBaseAddress("company-1", "c1", "  ")).toBe("skipped");
  expect(await syncDeliveryBaseAddress("company-1", "local-abc", "서울")).toBe("skipped");
  expect(fetchSpy).not.toHaveBeenCalled();
});
