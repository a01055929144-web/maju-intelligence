import { afterEach, expect, it, vi } from "vitest";
import { linkNewCustomers } from "@/lib/customers/customer-lead-link";
import { supabaseRequest } from "@/lib/store/00-core";

vi.mock("@/lib/store/00-core", () => ({ supabaseRequest: vi.fn() }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it("기본 꺼짐과 다른 회사는 호출하지 않는다", async () => {
  vi.stubEnv("FEATURE_CUSTOMER_LEAD_LINK_COMPANY_IDS", "");
  await linkNewCustomers("a", ["one"]);
  vi.stubEnv("FEATURE_CUSTOMER_LEAD_LINK_COMPANY_IDS", "a");
  await linkNewCustomers("b", ["one"]);
  expect(supabaseRequest).not.toHaveBeenCalled();
});

it("신규 단건은 회사와 거래처를 한 번 전달한다", async () => {
  vi.stubEnv("FEATURE_CUSTOMER_LEAD_LINK_COMPANY_IDS", "b, a");
  await linkNewCustomers("a", ["one"]);
  expect(supabaseRequest).toHaveBeenCalledTimes(1);
  expect(supabaseRequest).toHaveBeenCalledWith("rpc/link_customer_lead_v1", {
    method: "POST", body: JSON.stringify({ p_company: "a", p_customer: "one" })
  });
});

it("일괄 저장에서 중복을 건너뛰고 실패해도 다음 묶음을 처리한다", async () => {
  vi.stubEnv("FEATURE_CUSTOMER_LEAD_LINK_COMPANY_IDS", "a");
  const log = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.mocked(supabaseRequest).mockRejectedValueOnce(new Error("synthetic"));
  await expect(linkNewCustomers("a", ["one", "one", "two", "three", "four", "five", "six"])).resolves.toBeUndefined();
  expect(supabaseRequest).toHaveBeenCalledTimes(6);
  expect(log).toHaveBeenCalledWith("[customer-lead] 연결 실패");
});
