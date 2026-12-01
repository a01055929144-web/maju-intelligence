import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), audit: vi.fn(), db: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.auth }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.db }));
vi.mock("@/lib/store/07-sensitive-access-logs", () => ({ recordSensitiveAccessLog: mocks.audit }));
import { GET, POST } from "../app/api/mobile/driver-stop-contact/route";

const stopId = "10000000-0000-4000-8000-000000000001";
const request = (method = "GET") => new NextRequest(`https://test/api/mobile/driver-stop-contact?stopId=${stopId}`, { method, headers: method === "POST" ? { origin: "https://test" } : undefined });

describe("driver stop contact", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ ok: true, companyId: "company-a", customerSession: { companyMemberId: "member-a", duties: ["delivery"], name: "기사", userId: "user-a" } });
    mocks.audit.mockResolvedValue(true);
    mocks.db.mockResolvedValueOnce([{ customer_id: "customer-a", order_id: "order-a" }]).mockResolvedValueOnce([{ delivery_recipient_phone_snapshot: "synthetic-phone" }]);
  });

  it("returns one assigned stop contact only after a phone-free audit", async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(mocks.db.mock.calls[0][0]).toContain("company_id=eq.company-a");
    expect(mocks.db.mock.calls[0][0]).toContain("driver_member_id=eq.member-a");
    expect(mocks.db.mock.calls[0][0]).toContain("route_date=eq.");
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ item: "owner_phone", pagePath: expect.stringContaining("/reveal") }));
    expect(JSON.stringify(mocks.audit.mock.calls[0])).not.toContain("synthetic-phone");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ phone: "synthetic-phone" });
  });

  it("rejects a non-delivery role before reading a stop", async () => {
    mocks.auth.mockResolvedValue({ ok: true, companyId: "company-a", customerSession: { companyMemberId: "member-a", duties: [], userId: "user-a" } });
    expect((await GET(request())).status).toBe(401);
    expect(mocks.db).not.toHaveBeenCalled();
  });

  it("does not reveal another driver, date, or company stop", async () => {
    mocks.db.mockReset().mockResolvedValueOnce([]);
    expect((await GET(request())).status).toBe(404);
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("returns a phone-free preparing response only when the snapshot column is missing", async () => {
    mocks.db.mockReset()
      .mockResolvedValueOnce([{ customer_id: "customer-a", order_id: "order-a" }])
      .mockRejectedValueOnce(new Error("PGRST204 Could not find the 'delivery_recipient_phone_snapshot' column of 'store_orders' in the schema cache"));
    const response = await GET(request());
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ message: "연락처 준비 중" });
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("does not hide unrelated order lookup failures", async () => {
    mocks.db.mockReset()
      .mockResolvedValueOnce([{ customer_id: "customer-a", order_id: "order-a" }])
      .mockRejectedValueOnce(new Error("42703 column unrelated_column does not exist"));
    await expect(GET(request())).rejects.toThrow("unrelated_column");
  });

  it("records a tel request without claiming a completed call", async () => {
    mocks.db.mockReset().mockResolvedValueOnce([{ customer_id: "customer-a", order_id: "order-a" }]);
    expect((await POST(request("POST"))).status).toBe(200);
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ pagePath: expect.stringContaining("/tel") }));
    expect(JSON.stringify(mocks.audit.mock.calls[0])).not.toContain("synthetic-phone");
  });
});
