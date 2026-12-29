import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn(), assignment: vi.fn(), access: vi.fn(), enabled: vi.fn(), list: vi.fn(), create: vi.fn(), cancel: vi.fn(), origin: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getCustomerSession: mocks.session, getCustomerAssignmentKeys: mocks.assignment }));
vi.mock("@/lib/store", () => ({ canAccessAssignedCustomer: mocks.access }));
vi.mock("@/lib/store/07-store-customer-staff-invite", () => ({ customerStaffInviteEnabled: mocks.enabled,
  listCustomerStaffInvites: mocks.list, createCustomerStaffInvite: mocks.create, cancelCustomerStaffInvite: mocks.cancel }));
vi.mock("@/lib/store/07-store-owner-provisioning", () => ({ getStorePublicBaseUrl: mocks.origin }));
import { DELETE, GET, POST } from "../app/api/customers/[id]/store-staff-invites/route";

const companyId = "10000000-0000-4000-8000-000000000001";
const customerId = "20000000-0000-4000-8000-000000000001";
const params = { params: Promise.resolve({ id: customerId }) };
const request = (method: string, body?: unknown, origin = "https://store.test") => new NextRequest(`https://store.test/api/customers/${customerId}/store-staff-invites`, {
  method, headers: { origin, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.mockResolvedValue({ companyId, companyMemberId: "actor", workspaceRole: "manager" });
  mocks.assignment.mockReturnValue({ staffMemberId: "actor", legacyManagerKeys: [], legacyTerritoryKeys: [] });
  mocks.access.mockResolvedValue(true); mocks.enabled.mockReturnValue(true);
  mocks.origin.mockReturnValue("https://store.test");
});

describe("company staff preregistration route", () => {
  it("fails closed for other origin, other company or unassigned customer", async () => {
    expect((await POST(request("POST", { displayName: "직원", phone: "01012345678" }, "https://other.test"), params)).status).toBe(403);
    mocks.enabled.mockReturnValue(false);
    expect((await GET(request("GET"), params)).status).toBe(404);
    mocks.enabled.mockReturnValue(true); mocks.access.mockResolvedValue(false);
    expect((await GET(request("GET"), params)).status).toBe(403);
    expect(mocks.assignment).toHaveBeenCalledWith(expect.objectContaining({ workspaceRole: "manager" }), { forceScope: true });
    expect(mocks.access).toHaveBeenCalledWith(companyId, customerId, expect.objectContaining({ staffMemberId: "actor" }));
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it("uses the verified company and actor, returning only a one-time invite URL", async () => {
    mocks.create.mockResolvedValue({ token: "a".repeat(43), expiresAt: "2099-01-01T00:00:00Z" });
    const response = await POST(request("POST", { displayName: "직원", phone: "01012345678", companyId: "forged" }), params);
    expect(response.status).toBe(200);
    expect(mocks.create).toHaveBeenCalledWith({ companyId, customerId, actorMemberId: "actor", displayName: "직원", phone: "01012345678" });
    const body = await response.json();
    expect(body.inviteUrl).toBe(`https://store.test/store/member-invite#${"a".repeat(43)}`);
    expect(JSON.stringify(body)).not.toContain("01012345678");
  });

  it("rejects malformed input and scopes cancellation to its customer", async () => {
    expect((await POST(request("POST", {}), params)).status).toBe(400);
    const inviteId = "30000000-0000-4000-8000-000000000001";
    expect((await DELETE(request("DELETE", { inviteId }), params)).status).toBe(200);
    expect(mocks.cancel).toHaveBeenCalledWith(companyId, customerId, inviteId);
  });
});
