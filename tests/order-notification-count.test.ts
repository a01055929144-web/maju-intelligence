import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ session: vi.fn(), feature: vi.fn(), enabled: vi.fn(), request: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ getCustomerSession: mocks.session }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.feature }));
vi.mock("@/lib/pricing/feature", () => ({ priceSheetsEnabled: mocks.enabled }));
vi.mock("@/lib/pricing/store-order-feature", () => ({ storeOrderingEnabled: mocks.enabled }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.request }));
import { GET } from "../app/api/customer/order-notification-count/route";
const countRequest = () => new Request("https://app.example.test/api/customer/order-notification-count");
const company = "00000000-0000-4000-8000-000000000001";
beforeEach(() => { vi.resetAllMocks(); mocks.session.mockResolvedValue({ companyId: company, userId: "owner", workspaceRole: "owner" }); mocks.feature.mockReturnValue(true); mocks.enabled.mockReturnValue(true); mocks.request.mockResolvedValue([]); });
it("uses submitted orders for initial and reopened counts, unaffected by processed notification history", async () => {
  const orders = [{ id: "reopened", status: "submitted" }, { id: "confirmed", status: "received" }];
  mocks.request.mockImplementation(async (path: string) => {
    if (path.startsWith("store_order_change_events?")) return [];
    expect(path).toBe("store_orders?select=id&company_id=eq." + company + "&status=eq.submitted&limit=100");
    return orders.filter(order => order.status === "submitted");
  });
  const response = await GET(countRequest()); expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual({ count: 1, liveUpdates: true });
  orders[0].status = "received"; expect(await (await GET(countRequest())).json()).toMatchObject({ count: 0 });
  orders[0].status = "submitted"; expect(await (await GET(countRequest())).json()).toMatchObject({ count: 1 });
  expect(mocks.request.mock.calls.every(call => call.length === 1)).toBe(true);
});
it("caps counts without returning identifiers or changing any row", async () => {
  mocks.request.mockImplementation(async (path: string) => path.startsWith("store_order_change_events?") ? [] : Array.from({ length: 100 }, () => ({ id: "private-order" })));
  expect(await (await GET(countRequest())).json()).toEqual({ count: 100, liveUpdates: true });
});
it("rejects missing session, driver/member/admin preview, and OFF without database access", async () => {
  mocks.session.mockResolvedValueOnce(null); expect((await GET(countRequest())).status).toBe(401);
  for (const workspaceRole of ["driver", "member"]) {
    mocks.session.mockResolvedValueOnce({ companyId: company, userId: "x", workspaceRole }); expect((await GET(countRequest())).status).toBe(403);
  }
  mocks.enabled.mockReturnValue(false); expect((await GET(countRequest())).status).toBe(404); expect(mocks.request).not.toHaveBeenCalled();
});
it("preserves sales access, uses authenticated company and exposes failure instead of false zero", async () => {
  mocks.session.mockResolvedValue({ companyId: "other-company", userId: "sales", workspaceRole: "sales" });
  expect((await GET(countRequest())).status).toBe(200); expect(mocks.request.mock.calls[0][0]).toContain("company_id=eq.other-company");
  mocks.request.mockRejectedValueOnce(new Error("offline")); expect((await GET(countRequest())).status).toBe(503);
});
it("includes app and link orders once from submitted orders, with scoped names and only five recent rows", async () => {
  const rows = Array.from({ length: 7 }, (_, index) => ({ id: `order-${index}`, customer_id: `customer-${index}`,
    submitted_at: "2026-11-30T00:00:00Z", updated_at: "2026-11-30T01:00:00Z" }));
  mocks.request.mockImplementation(async (path: string) => {
    if (path.startsWith("store_order_change_events?")) return [];
    expect(path).toContain(`company_id=eq.${company}`);
    if (path.startsWith("normalized_customers?")) {
      expect(path).toContain("select=id,customer_name");
      expect(path).not.toContain("customer-5");
      return [{ id: "customer-0", customer_name: "합성 앱 매장" }];
    }
    expect(path).toContain("status=eq.submitted");
    expect(path).toContain("order=updated_at.desc,id.desc");
    expect(path).not.toMatch(/company_notifications|link_id=|store_account_id=/);
    return rows;
  });
  const response = await GET(new Request("https://app.example.test/api/customer/order-notification-count?includeOrders=1&companyId=foreign"));
  const body = await response.json();
  expect(body.count).toBe(7); expect(body.orders).toHaveLength(5);
  expect(body.orders[0]).toEqual({ id: "order-0", notificationType: "new_order", subject: "합성 앱 매장", createdAt: "2026-11-30T01:00:00Z" });
  expect(body.orders[1].subject).toBe("매장");
  expect(mocks.request.mock.calls.every(call => call.length === 1)).toBe(true);
});
it("gates detailed rows and reports name lookup failures instead of pretending there are no orders", async () => {
  const request = new Request("https://app.example.test/api/customer/order-notification-count?includeOrders=1");
  mocks.feature.mockReturnValue(false);
  expect((await GET(request)).status).toBe(404); expect(mocks.request).not.toHaveBeenCalled();
  mocks.feature.mockReturnValue(true);
  mocks.request.mockImplementation(async (path: string) => {
    if (path.startsWith("store_order_change_events?")) return [];
    if (path.startsWith("normalized_customers?")) throw new Error("offline");
    return [{ id: "order", customer_id: "customer" }];
  });
  expect((await GET(request)).status).toBe(503);
});
