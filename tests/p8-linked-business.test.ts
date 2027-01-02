import { expect, it, vi } from "vitest";
import { linkedBusinessNames } from "@/lib/lead-link-reviews";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/store/00-core", () => ({ supabaseRequest: request }));

it("거래처의 확정 리드만 중복 없이 조회한다", async () => {
  request.mockResolvedValueOnce(["one", "two", "one"].map(lead_id => ({ lead_id, customer_id: "fixture" }))
    .concat([{ lead_id: "other", customer_id: "outside" }]))
    .mockResolvedValueOnce([{ id: "one", name: "합성 식당" }, { id: "two", name: "합성 식당(채소)" }]);
  expect(await linkedBusinessNames("company", { customerId: "fixture" })).toEqual(["합성 식당", "합성 식당(채소)"]);
  expect(request.mock.calls[1][0]).toContain("company_id=eq.company&id=in.(one,two)");
});

it("리드에서 연결 거래처만 조회하며 미연결은 추가 조회하지 않는다", async () => {
  request.mockClear().mockResolvedValueOnce([{ lead_id: "one", customer_id: "fixture" }])
    .mockResolvedValueOnce([{ id: "fixture", name: "합성 고객" }]).mockResolvedValueOnce([]);
  expect(await linkedBusinessNames("company", { leadId: "one" })).toEqual(["합성 고객"]);
  expect(await linkedBusinessNames("company", { leadId: "none" })).toEqual([]);
  expect(request).toHaveBeenCalledTimes(3);
});
