import { expect, it, vi } from "vitest";
import { listAdminStoreInquiries, referralOperationsHref } from "@/application/admin/inquiry-pipeline";

const request = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/store", () => ({ supabaseRequest: request }));
vi.mock("@/lib/store/07-staff-access", () => ({}));
vi.mock("web-push", () => ({}));

it("꺼짐·빈 목록·오류를 구분하고 두 회사의 전화 원문을 제외한다", async () => {
  try {
    vi.stubEnv("FEATURE_STORE_INQUIRY_COMPANY_IDS", "");
    expect(await listAdminStoreInquiries()).toBeNull();
    expect(request).not.toHaveBeenCalled();
    vi.stubEnv("FEATURE_STORE_INQUIRY_COMPANY_IDS", "00000000-0000-4000-8000-000000000001,00000000-0000-4000-8000-000000000002");
    request.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("fixture"));
    expect(await listAdminStoreInquiries()).toEqual([]);
    await expect(listAdminStoreInquiries()).rejects.toThrow("fixture");
    const phone = "0".repeat(11);
    const companies = ["a", "b"].map(id => ({ id, name: "합성" + id }));
    request.mockResolvedValueOnce(companies.map(({ id }) => ({
      id, company_id: id, phone, interest: phone, store_name: phone, status: "new", created_at: new Date().toISOString()
    }))).mockResolvedValueOnce(companies);
    const rows = await listAdminStoreInquiries();
    expect(rows?.map(row => row.company)).toEqual(["합성a", "합성b"]);
    expect(rows?.[0].phone).toContain("****");
    expect(JSON.stringify(rows)).not.toContain(phone);
  } finally {
    vi.unstubAllEnvs();
  }
});

it("D3 배포 범위가 있어야 기존 운영함을 연결한다", async () => {
  const flags = await import("@/lib/feature-flags");
  const rollout = vi.spyOn(flags, "hasFeatureRollout");
  try {
    rollout.mockReturnValue(false);
    expect(referralOperationsHref()).toBeNull();
    rollout.mockReturnValue(true);
    expect(referralOperationsHref()).toBe("/admin/partners/referrals");
  } finally {
    rollout.mockRestore();
  }
});
it("D3 기한 초과와 첫 거래를 표시하고 D4 조회 불가를 구분한다", async () => {
  const flags = await import("@/lib/feature-flags");
  vi.spyOn(flags, "hasFeatureRollout").mockReturnValue(true);
  vi.spyOn(flags, "isFeatureEnabled").mockReturnValue(true);
  try {
    request.mockClear();
    const id = "00000000-0000-4000-8000-000000000002";
    request.mockResolvedValueOnce([{ company_id: id }]).mockResolvedValueOnce([{
      id: "fixture", target_company_id: id, source_company_id: "fixture-source",
      consent_at: "2020-01-01T00:00:00Z", due_at: "2020-01-02T00:00:00Z", status: "first_trade"
    }]);
    request.mockRejectedValueOnce(new Error("missing relation"));
    const { listAdminReferrals } = await import("@/application/admin/inquiry-pipeline");
    expect(await listAdminReferrals()).toMatchObject([{ overdue: true, trade: "첫 거래", settlement: "조회 불가" }]);
    expect(request).toHaveBeenCalledTimes(3);
    expect(request.mock.calls[1][0]).not.toContain("phone");
  } finally {
    vi.restoreAllMocks();
  }
});
