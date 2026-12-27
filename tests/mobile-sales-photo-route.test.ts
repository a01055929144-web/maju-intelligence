import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getRequestAuthScope: vi.fn(), scopeHasCapability: vi.fn(),
  areStructuredFieldRecordsEnabled: vi.fn(), isFeatureEnabled: vi.fn(),
  verifyUploadedMedia: vi.fn(), resolveRecontactAt: vi.fn(), supabaseRequest: vi.fn(), recordLeadContact: vi.fn()
}));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.getRequestAuthScope,
  scopeHasCapability: mocks.scopeHasCapability, getCustomerOperationalName: () => "합성 담당",
  getCustomerAssignmentKeys: () => ({}) }));
vi.mock("@/lib/feature-modules", () => ({ areStructuredFieldRecordsEnabled: mocks.areStructuredFieldRecordsEnabled }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.isFeatureEnabled }));
vi.mock("@/lib/field-records/storage", () => ({ verifyUploadedMedia: mocks.verifyUploadedMedia }));
vi.mock("@/application/lead/resolve-recontact", () => ({ resolveRecontactAt: mocks.resolveRecontactAt }));
vi.mock("@/application/lead/manage-lead-actions", () => ({ recordLeadContact: mocks.recordLeadContact }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.supabaseRequest, canAccessAssignedCustomer: vi.fn(), leadActionRepository: {} }));

import { POST } from "@/app/api/customer/structured-field-records/route";
import { POST as legacyActionPOST } from "@/app/api/leads/permits/[id]/action/route";

const body = { kind: "lead_sales_photo", leadId: "lead-a", memo: "합성 방문", idempotencyKey: "photo-key-0001",
  action: { actionType: "visit", result: "interested" }, items: [],
  photo: { path: "company-a/field-records/hash/0.jpg", mimeType: "image/jpeg", size: 5 } };
const request = (value: unknown) => new NextRequest("https://example.test/api/customer/structured-field-records", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });

describe("mobile sales photo atomic route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getRequestAuthScope.mockResolvedValue({ ok: true, companyId: "company-a", customerSession: { userId: "user-a" } });
    mocks.scopeHasCapability.mockReturnValue(true);
    mocks.areStructuredFieldRecordsEnabled.mockReturnValue(false);
    mocks.isFeatureEnabled.mockReturnValue(true);
    mocks.verifyUploadedMedia.mockResolvedValue({ ok: true });
    mocks.resolveRecontactAt.mockResolvedValue("2026-12-28T09:00:00+09:00");
    mocks.supabaseRequest.mockResolvedValue({ actionId: "action-a", replayed: false });
    mocks.recordLeadContact.mockResolvedValue({ actionId: "legacy-action-a" });
  });

  it("keeps the existing contact save available without the photo flag or its SQL", async () => {
    mocks.isFeatureEnabled.mockReturnValue(false);
    mocks.supabaseRequest.mockRejectedValue(new Error("photo RPC is not installed"));

    const photoResponse = await POST(request(body));
    expect(photoResponse.status).toBe(404);
    const legacyResponse = await legacyActionPOST(request({ actionType: "visit", memo: "합성 방문", result: "interested" }), {
      params: Promise.resolve({ id: "lead-a" })
    });
    expect(legacyResponse.status).toBe(200);
    expect(mocks.recordLeadContact).toHaveBeenCalledOnce();
    expect(mocks.verifyUploadedMedia).not.toHaveBeenCalled();
    expect(mocks.supabaseRequest).not.toHaveBeenCalled();
  });

  it("keeps original structured record kinds off while the photo flag alone is on", async () => {
    const response = await POST(request({ ...body, kind: "lead_sales_offer" }));
    expect(response.status).toBe(404);
    expect(mocks.supabaseRequest).not.toHaveBeenCalled();
  });

  it("rejects missing photo, forbidden company capability, and unverified uploads before creating an action", async () => {
    expect((await POST(request({ ...body, photo: null }))).status).toBe(400);
    mocks.scopeHasCapability.mockReturnValue(false);
    expect((await POST(request(body))).status).toBe(403);
    mocks.scopeHasCapability.mockReturnValue(true);
    mocks.verifyUploadedMedia.mockResolvedValue({ ok: false });
    expect((await POST(request(body))).status).toBe(400);
    expect(mocks.supabaseRequest).not.toHaveBeenCalled();
  });

  it("verifies the owned upload and sends an auto follow-up to one atomic RPC", async () => {
    const response = await POST(request(body));
    expect(response.status).toBe(200);
    expect(mocks.verifyUploadedMedia).toHaveBeenCalledWith("company-a", "photo-key-0001", [
      { kind: "photo", ...body.photo }
    ]);
    expect(mocks.supabaseRequest).toHaveBeenCalledOnce();
    const [path, init] = mocks.supabaseRequest.mock.calls[0];
    expect(path).toBe("rpc/record_mobile_sales_photo_v1");
    expect(JSON.parse(init.body)).toMatchObject({ p_company_id: "company-a", p_idempotency_key: "photo-key-0001",
      p_action: { followUpAt: "2026-12-28T09:00:00+09:00" }, p_path: body.photo.path });
  });
});
