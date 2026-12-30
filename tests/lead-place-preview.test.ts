import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/leads/permits/[id]/convert/route";
import { getCustomerMaster, supabaseRequest } from "@/lib/store";

vi.mock("@/lib/auth", () => ({
  getRequestAuthScope: () => ({ ok: true, companyId: "fixture-company", customerSession: {} }),
  scopeHasCapability: () => true,
  getCustomerAssignmentKeys: () => ({ names: ["fixture"] })
}));
vi.mock("@/lib/store", () => ({
  getPermitLeadConversionPreview: () => ({ recommendation: {} }),
  getCustomerMaster: vi.fn(),
  supabaseRequest: vi.fn()
}));

const preview = () => GET(new NextRequest("https://fixture.test/convert?checkPlace=1"), { params: Promise.resolve({ id: "fixture-lead" }) });
const number = "12345" + "67890";
beforeEach(() => vi.resetAllMocks());

it("회사·담당자 범위에서 다른 상호만 안내하고 원장 정보는 보내지 않는다", async () => {
  vi.mocked(supabaseRequest).mockResolvedValue([{ business_name: "가상점", address: "합성층", business_number: number }]);
  for (const customerName of ["가상 점", "가상점 별관"]) {
    vi.mocked(getCustomerMaster).mockResolvedValue({
      source: "supabase", truncated: false,
      customers: [{ id: "other", customerName, address: "합성층", businessNumber: number } as Awaited<ReturnType<typeof getCustomerMaster>>["customers"][number]]
    });
    expect(await (await preview()).json()).toEqual({ recommendation: {}, otherPlace: customerName === "가상점 별관" });
  }
  expect(supabaseRequest).toHaveBeenCalledWith(expect.stringContaining("company_id=eq.fixture-company&id=eq.fixture-lead"));
  expect(getCustomerMaster).toHaveBeenCalledWith("fixture-company", { assignmentKeys: { names: ["fixture"] }, offset: 0 });
});

it("번호가 없는 리드는 원장을 조회하지 않는다", async () => {
  vi.mocked(supabaseRequest).mockResolvedValue([{ business_name: "가상점", business_number: null }]);
  expect((await (await preview()).json()).otherPlace).toBe(false);
  expect(getCustomerMaster).not.toHaveBeenCalled();
});
