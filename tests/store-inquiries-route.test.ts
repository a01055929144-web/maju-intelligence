import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), capability: vi.fn(), create: vi.fn(), list: vi.fn(), notify: vi.fn(), phone: vi.fn(), update: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.auth, scopeHasCapability: mocks.capability }));
vi.mock("@/lib/store-inquiries", () => ({
  createStoreInquiry: mocks.create, getStoreInquiryPhone: mocks.phone, listStoreInquiries: mocks.list,
  notifyStoreInquiryStaff: mocks.notify, updateStoreInquiryStatus: mocks.update,
  StoreInquiryError: class StoreInquiryError extends Error { constructor(message: string, readonly status: number) { super(message); } },
}));

import { GET, PATCH } from "@/app/api/public/store-inquiries/route";

const companyId = "00000000-0000-4000-8000-000000000001";
const inquiryId = "00000000-0000-4000-8000-000000000002";
const scope = { ok: true, companyId, customerSession: { name: "합성 담당자", userId: "00000000-0000-4000-8000-000000000003" } };

describe("CX-F2b 문의 관리 API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue(scope);
    mocks.capability.mockReturnValue(true);
    mocks.list.mockResolvedValue([{ id: inquiryId, phoneMasked: "010-****-5678" }]);
    mocks.phone.mockResolvedValue("01012345678");
    mocks.update.mockResolvedValue({ status: "contacted" });
  });

  it("로그인과 manage_sales 권한 없이는 문의를 읽거나 바꾸지 않는다", async () => {
    mocks.auth.mockResolvedValueOnce({ ok: false });
    expect((await GET(new NextRequest("https://test/api/public/store-inquiries"))).status).toBe(401);
    mocks.capability.mockReturnValueOnce(false);
    expect((await PATCH(new NextRequest("https://test/api/public/store-inquiries", { method: "PATCH", body: "{}" }))).status).toBe(403);
    expect(mocks.list).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("목록은 회사 범위의 마스킹 결과만 반환한다", async () => {
    const response = await GET(new NextRequest("https://test/api/public/store-inquiries"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ inquiries: [{ id: inquiryId, phoneMasked: "010-****-5678" }] });
    expect(mocks.list).toHaveBeenCalledWith(companyId);
  });

  it("명시한 문의 한 건만 회사 범위에서 전화용 원문을 반환한다", async () => {
    const response = await GET(new NextRequest(`https://test/api/public/store-inquiries?id=${inquiryId}`));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ phone: "01012345678" });
    expect(mocks.phone).toHaveBeenCalledWith(companyId, inquiryId);
  });

  it("contacted 상태를 인증된 담당자와 회사 범위로 저장한다", async () => {
    const response = await PATCH(new NextRequest("https://test/api/public/store-inquiries", {
      method: "PATCH", body: JSON.stringify({ id: inquiryId, status: "contacted" }),
    }));
    expect(response.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith(companyId, inquiryId, "contacted", {
      name: "합성 담당자", userId: "00000000-0000-4000-8000-000000000003",
    });
  });
});
