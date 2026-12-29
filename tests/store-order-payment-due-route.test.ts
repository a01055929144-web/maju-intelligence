import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ enabled: vi.fn(), member: vi.fn(), read: vi.fn() }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.enabled }));
vi.mock("@/lib/store/07-store-member-context", () => ({ getStoreMemberContext: mocks.member }));
vi.mock("@/lib/store/08-store-order-payment-due", () => ({ readStoreOrderPaymentDue: mocks.read }));
import { GET } from "@/app/api/store/order-payment-due/route";

const companyId = "00000000-0000-4000-8000-000000000001";
const storeAccountId = "10000000-0000-4000-8000-000000000001";
const orderId = "30000000-0000-4000-8000-000000000001";
const request = (company = companyId, store = storeAccountId, order = orderId) =>
  new NextRequest(`https://test/api/store/order-payment-due?companyId=${company}&storeAccountId=${store}&orderId=${order}`);

describe("store order payment due route", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.enabled.mockReturnValue(true); mocks.member.mockResolvedValue({ companyId, storeAccountId }); });

  it("rejects malformed or disabled scopes before the verified read", async () => {
    expect((await GET(request("forged"))).status).toBe(404);
    mocks.enabled.mockReturnValue(false);
    expect((await GET(request())).status).toBe(404);
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("returns only the stored due snapshot for an allowed member and order", async () => {
    mocks.read.mockResolvedValue({ date: "2026-12-28", rule: "15일" });
    const response = await GET(request());
    expect(await response.json()).toEqual({ due: { date: "2026-12-28", rule: "15일" } });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.read).toHaveBeenCalledExactlyOnceWith({ companyId, storeAccountId }, orderId);
  });

  it("does not expose another scope or an internal read error", async () => {
    mocks.member.mockResolvedValueOnce(null);
    expect((await GET(request())).status).toBe(404);
    expect(mocks.read).not.toHaveBeenCalled();
    mocks.read.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("private database detail"));
    expect((await GET(request())).status).toBe(404);
    const response = await GET(request());
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("private database detail");
  });
});
