import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ db: vi.fn(), allowlisted: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../lib/store", () => ({ supabaseRequest: mocks.db }));
vi.mock("../lib/store/07-store-member-feature", () => ({ isStoreMemberCompanyAllowlisted: mocks.allowlisted }));
import { createCustomerStaffInvite, customerStaffInviteEnabled, getPreparedCustomerStaffInvite,
  listCustomerStaffInvites } from "../lib/store/07-store-customer-staff-invite";

const companyId = "10000000-0000-4000-8000-000000000001";
const customerId = "20000000-0000-4000-8000-000000000001";

beforeEach(() => { vi.clearAllMocks(); vi.unstubAllEnvs(); vi.stubEnv("STORE_MEMBER_SESSION_ENABLED", "true"); mocks.allowlisted.mockReturnValue(true); });

describe("customer preregistered store staff", () => {
  it("remains off without a company allowlist", async () => {
    expect(customerStaffInviteEnabled(companyId)).toBe(false);
    expect(await getPreparedCustomerStaffInvite("a".repeat(43))).toBeNull();
    expect(mocks.db).not.toHaveBeenCalled();
  });

  it("stores a hashed one-use link and normalizes only 010 phones", async () => {
    expect(await createCustomerStaffInvite({ companyId, customerId, actorMemberId: "actor", displayName: " ", phone: "010-1234-5678" })).toBeNull();
    expect(await createCustomerStaffInvite({ companyId, customerId, actorMemberId: "actor", displayName: "직원", phone: "02-1234-5678" })).toBeNull();
    expect(mocks.db).not.toHaveBeenCalled();
    mocks.db.mockResolvedValue(undefined);
    const invite = await createCustomerStaffInvite({ companyId, customerId, actorMemberId: "actor", displayName: " 직원 ", phone: "010-1234-5678" });
    expect(mocks.db.mock.calls[0][0]).toBe("rpc/prepare_store_customer_staff_invite_v1");
    const body = JSON.parse(mocks.db.mock.calls[0][1].body);
    expect(invite?.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(body).toMatchObject({ p_company_id: companyId, p_customer_id: customerId, p_display_name: "직원", p_phone: "01012345678" });
    expect(body.p_invite_token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(body)).not.toContain(invite?.token);
  });

  it("requires an allowlisted company and its active store before Kakao acceptance", async () => {
    vi.stubEnv("FEATURE_STORE_CUSTOMER_STAFF_INVITES_COMPANY_IDS", companyId);
    mocks.db.mockResolvedValueOnce([{ id: "invite", company_id: companyId, customer_id: customerId, phone: "01012345678" }])
      .mockResolvedValueOnce([]);
    expect(await getPreparedCustomerStaffInvite("a".repeat(43))).toBeNull();
    mocks.db.mockResolvedValueOnce([{ id: "invite", company_id: companyId, customer_id: customerId, phone: "01012345678" }])
      .mockResolvedValueOnce([{ id: "store" }]);
    expect(await getPreparedCustomerStaffInvite("a".repeat(43))).toMatchObject({ companyId, storeAccountId: "store", expectedPhone: "01012345678", customerInvite: true });
    expect(String(mocks.db.mock.calls[3][0])).toContain(`company_id=eq.${companyId}`);
    mocks.allowlisted.mockReturnValue(false);
    mocks.db.mockResolvedValueOnce([{ id: "invite", company_id: companyId, customer_id: customerId, phone: "01012345678" }]);
    expect(await getPreparedCustomerStaffInvite("a".repeat(43))).toBeNull();
  });

  it("returns only the last four phone digits to the company UI", async () => {
    mocks.db.mockResolvedValueOnce([{ id: "invite", display_name: "직원", phone: "01012345678", expires_at: "2099-01-01T00:00:00Z", consumed_at: null, cancelled_at: null }])
      .mockResolvedValueOnce([{ id: "store" }]);
    const result = await listCustomerStaffInvites(companyId, customerId);
    expect(result).toMatchObject({ storeReady: true, invites: [{ phoneLast4: "5678", status: "pending" }] });
    expect(JSON.stringify(result)).not.toContain("01012345678");
  });
});
