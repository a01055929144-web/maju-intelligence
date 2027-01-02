import { afterEach, expect, it, vi } from "vitest";
import { countPastDeliveryOrders } from "../application/admin/past-delivery-orders";

vi.mock("@/lib/store/00-core", () => ({
  getSupabaseConfig: () => ({ url: "https://synthetic.invalid", serviceRoleKey: "synthetic" }),
}));

afterEach(() => { vi.unstubAllGlobals(); });

it.each([true, false])("관리자 집계는 본사와 선택한 파일럿을 제외한다 (%s)", async excludePilot => {
  const request = vi.fn().mockResolvedValue(new Response(null, { headers: { "content-range": "0-0/1234" } }));
  vi.stubGlobal("fetch", request);
  expect(await countPastDeliveryOrders(excludePilot)).toBe(1234);
  const [path, options] = request.mock.calls[0];
  expect(options.method).toBe("HEAD");
  expect(options.headers.Prefer).toBe("count=exact");
  expect(path).toContain(excludePilot ? "not.in.(internal,pilot)" : "not.in.(internal)");
  expect(path).toContain("status=in.(submitted,received,in_delivery)&delivery_date=lt.");
});

it("정확한 집계가 없는 응답을 0건과 구분한다", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(null)).mockResolvedValueOnce(
    new Response(null, { headers: { "content-range": "*/0" } })
  ));
  await expect(countPastDeliveryOrders(false)).rejects.toThrow();
  expect(await countPastDeliveryOrders(false)).toBe(0);
});
