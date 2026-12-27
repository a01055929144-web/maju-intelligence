import { NextRequest } from "next/server";
import { GET } from "@/app/api/leads/customer-links/route";
import { listPermitLeads } from "@/lib/store";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { afterEach, expect, it, vi } from "vitest";
import { linkNewCustomers } from "@/lib/customers/customer-lead-link";
import { supabaseRequest } from "@/lib/store/00-core";

vi.mock("@/lib/auth", () => ({ getRequestAuthScope: vi.fn(), scopeHasCapability: vi.fn() }));
vi.mock("@/lib/store", () => ({ listPermitLeads: vi.fn() }));
vi.mock("@/lib/store/00-core", () => ({ supabaseRequest: vi.fn() }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

const target = "00000000-0000-4000-8000-000000000001";
const request = () => new NextRequest("https://example.test/api/leads/customer-links?customerId=" + target);

it("회사 권한이 없거나 스위치가 꺼져 있으면 상세 조회를 생략한다", async () => {
  vi.mocked(getRequestAuthScope).mockResolvedValue({ ok: true, companyId: "b" } as Awaited<ReturnType<typeof getRequestAuthScope>>);
  vi.stubEnv("FEATURE_CUSTOMER_LEAD_LINK_COMPANY_IDS", "a");
  expect((await GET(request())).status).toBe(403);
  vi.mocked(scopeHasCapability).mockReturnValue(true);
  expect(await (await GET(request())).json()).toEqual({ leads: [] });
  expect(listPermitLeads).not.toHaveBeenCalled();
});

it("인증 회사와 요청한 거래처로만 상세를 제한한다", async () => {
  vi.stubEnv("FEATURE_CUSTOMER_LEAD_LINK_COMPANY_IDS", "a");
  vi.mocked(getRequestAuthScope).mockResolvedValue({ ok: true, companyId: "a" } as Awaited<ReturnType<typeof getRequestAuthScope>>);
  vi.mocked(scopeHasCapability).mockReturnValue(true);
  vi.mocked(listPermitLeads).mockResolvedValue({ leads: [{ matchedCustomerId: target }, { matchedCustomerId: "other" }], total: 2 } as Awaited<ReturnType<typeof listPermitLeads>>);
  const response = await GET(request());
  expect(listPermitLeads).toHaveBeenCalledWith("a", expect.objectContaining({ linkedCustomerIds: [target] }));
  expect((await response.json()).leads).toEqual([{ matchedCustomerId: target }]);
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
  expect(supabaseRequest).toHaveBeenCalledWith("rpc/link_customer_lead_v2", {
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
