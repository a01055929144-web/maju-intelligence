import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  audit: vi.fn(),
  db: vi.fn(),
  enabled: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.auth }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.db }));
vi.mock("@/lib/store/07-store-access-password-feature", () => ({
  isStoreAccessPasswordReadEnabled: mocks.enabled,
}));
vi.mock("@/lib/store/07-sensitive-access-logs", () => ({ recordSensitiveAccessLog: mocks.audit }));

import { POST } from "@/app/api/mobile/store-access-password/route";

const companyId = "10000000-0000-4000-8000-000000000001";
const profileId = "20000000-0000-4000-8000-000000000002";
const stopId = "30000000-0000-4000-8000-000000000003";
const userId = "40000000-0000-4000-8000-000000000004";

const request = (body: Record<string, unknown>, origin = "http://localhost") => new Request(
  "http://localhost/api/mobile/store-access-password",
  { method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify(body) },
);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ ok: true, companyId, customerSession: { companyMemberId: "member-a", duties: ["delivery"], name: "기사", userId } });
  mocks.enabled.mockReturnValue(true);
  mocks.audit.mockResolvedValue(true);
  mocks.db.mockResolvedValueOnce([{ customer_id: "customer-a" }]).mockResolvedValueOnce([{ store_profile_id: profileId }]).mockResolvedValueOnce("7391");
});

describe("store access password route", () => {
  it("fails closed before the RPC when the feature is off", async () => {
    mocks.enabled.mockReturnValue(false);
    const response = await POST(request({ routeStopId: stopId }) as never);
    expect(response.status).toBe(404);
    expect(mocks.db).not.toHaveBeenCalled();
  });

  it("uses only the signed company and today's assigned stop, then audits without the password", async () => {
    const response = await POST(request({ companyId: "forged", userId: "forged", routeStopId: stopId }) as never);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ accessPassword: "7391" });
    expect(mocks.db.mock.calls[0][0]).toContain("driver_member_id=eq.member-a");
    expect(mocks.db.mock.calls[0][0]).toContain("route_date=eq.");
    expect(JSON.parse(mocks.db.mock.calls[2][1].body)).toEqual({
      p_actor_user: userId,
      p_company: companyId,
      p_route_stop: stopId,
      p_store_profile: profileId,
    });
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ item: "access_password", storeId: "customer-a" }));
    expect(JSON.stringify(mocks.audit.mock.calls)).not.toContain("7391");
  });

  it("rejects another driver or date before reading a profile", async () => {
    mocks.db.mockReset().mockResolvedValueOnce([]);
    const response = await POST(request({ routeStopId: stopId }) as never);
    expect(response.status).toBe(403);
    expect(JSON.stringify(await response.json())).not.toContain("7391");
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("does not expose the secret when the RPC denies access", async () => {
    mocks.db.mockReset()
      .mockResolvedValueOnce([{ customer_id: "customer-a" }])
      .mockResolvedValueOnce([{ store_profile_id: profileId }])
      .mockRejectedValueOnce(new Error("store_access_password_read_forbidden"));
    const response = await POST(request({ routeStopId: stopId }) as never);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ message: "출입 정보를 확인할 권한이 없습니다." });
  });

  it("rejects cross-origin and invalid identifiers before the RPC", async () => {
    expect((await POST(request({ routeStopId: stopId }, "https://evil.test") as never)).status).toBe(403);
    expect((await POST(request({ routeStopId: "bad" }) as never)).status).toBe(400);
    expect(mocks.db).not.toHaveBeenCalled();
  });

  it("fails closed when the audit cannot be recorded", async () => {
    mocks.audit.mockResolvedValue(false);
    const response = await POST(request({ routeStopId: stopId }) as never);
    expect(response.status).toBe(403);
    expect(JSON.stringify(await response.json())).not.toContain("7391");
  });
});
