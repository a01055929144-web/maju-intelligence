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
