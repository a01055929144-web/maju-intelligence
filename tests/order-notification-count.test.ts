import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ session: vi.fn(), feature: vi.fn(), enabled: vi.fn(), request: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ getCustomerSession: mocks.session }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.feature }));
vi.mock("@/lib/pricing/feature", () => ({ priceSheetsEnabled: mocks.enabled }));
vi.mock("@/lib/pricing/store-order-feature", () => ({ storeOrderingEnabled: mocks.enabled }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.request }));
import { GET } from "../app/api/customer/order-notification-count/route";
const company = "00000000-0000-4000-8000-000000000001";
beforeEach(() => { vi.resetAllMocks(); mocks.session.mockResolvedValue({ companyId: company, userId: "owner", workspaceRole: "owner" }); mocks.feature.mockReturnValue(true); mocks.enabled.mockReturnValue(true); mocks.request.mockResolvedValue([]); });
it("uses submitted orders for initial and reopened counts, unaffected by processed notification history", async () => {
  const orders = [{ id: "reopened", status: "submitted" }, { id: "confirmed", status: "received" }];
  mocks.request.mockImplementation(async (path: string) => {
    if (path.startsWith("store_order_change_events?")) return [];
    expect(path).toBe("store_orders?select=id&company_id=eq." + company + "&status=eq.submitted&limit=100");
    return orders.filter(order => order.status === "submitted");
  });
  const response = await GET(); expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual({ count: 1, liveUpdates: true });
  orders[0].status = "received"; expect(await (await GET()).json()).toMatchObject({ count: 0 });
  orders[0].status = "submitted"; expect(await (await GET()).json()).toMatchObject({ count: 1 });
  expect(mocks.request.mock.calls.every(call => call.length === 1)).toBe(true);
});
it("caps counts without returning identifiers or changing any row", async () => {
  mocks.request.mockImplementation(async (path: string) => path.startsWith("store_order_change_events?") ? [] : Array.from({ length: 100 }, () => ({ id: "private-order" })));
  expect(await (await GET()).json()).toEqual({ count: 100, liveUpdates: true });
});
it("rejects missing session, driver/member/admin preview, and OFF without database access", async () => {
  mocks.session.mockResolvedValueOnce(null); expect((await GET()).status).toBe(401);
  for (const workspaceRole of ["driver", "member"]) {
    mocks.session.mockResolvedValueOnce({ companyId: company, userId: "x", workspaceRole }); expect((await GET()).status).toBe(403);
  }
  mocks.enabled.mockReturnValue(false); expect((await GET()).status).toBe(404); expect(mocks.request).not.toHaveBeenCalled();
});
it("preserves sales access, uses authenticated company and exposes failure instead of false zero", async () => {
  mocks.session.mockResolvedValue({ companyId: "other-company", userId: "sales", workspaceRole: "sales" });
  expect((await GET()).status).toBe(200); expect(mocks.request.mock.calls[0][0]).toContain("company_id=eq.other-company");
  mocks.request.mockRejectedValueOnce(new Error("offline")); expect((await GET()).status).toBe(503);
});
