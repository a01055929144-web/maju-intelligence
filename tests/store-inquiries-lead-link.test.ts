import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.request }));
vi.mock("@/lib/store/07-staff-access", () => ({ getStaffAccessState: vi.fn() }));
vi.mock("@/lib/store-inquiry-feature", () => ({ storeInquiryEnabled: () => true }));
vi.mock("web-push", () => ({ sendNotification: vi.fn() }));

import { linkStoreInquiryLead, listStoreInquiries } from "@/lib/store-inquiries";

const companyId = "00000000-0000-4000-8000-000000000001";
const lead = (id: string, values: Record<string, unknown> = {}) => ({
  address: null, business_name: "합성 식당 (시험점)", business_number: null, company_id: companyId,
  id, latitude: null, longitude: null, merged_into_lead_id: null, phone: "010-1234-5678", ...values,
});
const inquiry = { interest: "가격표", phone: "01012345678", preferredTime: "morning" as const, storeName: "합성식당" };

describe("CX-F2b QR 문의 리드 연결", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("같은 회사 단일 리드만 QR 문의 행동을 남기며 전화 원문을 메모에 넣지 않는다", async () => {
    mocks.request.mockResolvedValueOnce([lead("lead-a")]).mockResolvedValueOnce(undefined);
    expect((await linkStoreInquiryLead(companyId, inquiry)).kind).toBe("matched");
    expect(mocks.request.mock.calls[0][0]).toContain(`company_id=eq.${companyId}`);
    expect(mocks.request).toHaveBeenNthCalledWith(2, "lead_actions", expect.objectContaining({ method: "POST" }));
    const body = JSON.parse(mocks.request.mock.calls[1][1].body);
    expect(body).toMatchObject({ action_type: "qr_inquiry", company_id: companyId, lead_id: "lead-a", result: "QR 문의" });
    expect(body.memo).toContain("morning");
    expect(body.memo).not.toContain(inquiry.phone);
  });

  it("복수 후보면 문의 행만 유지하고 리드 행동을 쓰지 않는다", async () => {
    mocks.request.mockResolvedValueOnce([lead("lead-a"), lead("lead-b")]);
    expect((await linkStoreInquiryLead(companyId, inquiry)).kind).toBe("ambiguous");
    expect(mocks.request).toHaveBeenCalledTimes(1);
  });

  it("후속 페이지의 중복 후보까지 읽기 전에는 단일 리드로 연결하지 않는다", async () => {
    const firstPage = [lead("lead-a"), ...Array.from({ length: 999 }, (_, index) => lead(`other-${index}`, {
      business_name: `다른 매장 ${index}`, phone: "010-9999-8888",
    }))];
    mocks.request.mockResolvedValueOnce(firstPage).mockResolvedValueOnce([lead("lead-b")]);
    expect((await linkStoreInquiryLead(companyId, inquiry)).kind).toBe("ambiguous");
    expect(mocks.request).toHaveBeenCalledTimes(2);
    expect(mocks.request.mock.calls[1][0]).toContain("offset=1000");
  });

  it("미일치면 문의 행만 유지한다", async () => {
    mocks.request.mockResolvedValueOnce([lead("lead-a", { business_name: "다른 매장", phone: "010-9999-8888" })]);
    expect((await linkStoreInquiryLead(companyId, inquiry)).kind).toBe("none");
    expect(mocks.request).toHaveBeenCalledTimes(1);
  });

  it("타회사 후보는 일치해도 리드 행동을 쓰지 않는다", async () => {
    mocks.request.mockResolvedValueOnce([lead("foreign", { company_id: "00000000-0000-4000-8000-000000000099" })]);
    expect((await linkStoreInquiryLead(companyId, inquiry)).kind).toBe("none");
    expect(mocks.request).toHaveBeenCalledTimes(1);
  });

  it("목록은 같은 회사 단일 리드만 연결하고 전화 원문은 반환하지 않는다", async () => {
    mocks.request.mockResolvedValueOnce([
      { consent_at: "2026-12-27T00:00:00Z", created_at: "2026-12-27T00:00:00Z", id: "inquiry-a",
        interest: "가격표", phone: "01012345678", preferred_time: "morning", source_code: null,
        status: "new", store_name: "합성식당" },
      { consent_at: "2026-12-27T00:01:00Z", created_at: "2026-12-27T00:01:00Z", id: "inquiry-b",
        interest: null, phone: "01099998888", preferred_time: null, source_code: null,
        status: "new", store_name: "미일치 매장" },
    ]).mockResolvedValueOnce([lead("lead-a")]);

    const rows = await listStoreInquiries(companyId);

    expect(mocks.request.mock.calls[0][0]).toContain(`company_id=eq.${companyId}`);
    expect(mocks.request.mock.calls[1][0]).toContain(`company_id=eq.${companyId}`);
    expect(rows).toEqual([
      expect.objectContaining({ id: "inquiry-a", leadId: "lead-a", leadName: "합성 식당 (시험점)", phoneMasked: "010-****-5678" }),
      expect.objectContaining({ id: "inquiry-b", leadId: null, leadName: null, phoneMasked: "010-****-8888" }),
    ]);
    expect(rows.map((row) => row.phone)).toEqual(["01012345678", "01099998888"]);
  });
});
