import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ session: vi.fn(), feature: vi.fn(), enabled: vi.fn(), request: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ getCustomerSession: mocks.session }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.feature }));
vi.mock("@/lib/pricing/feature", () => ({ priceSheetsEnabled: mocks.enabled }));
vi.mock("@/lib/pricing/store-order-feature", () => ({ storeOrderingEnabled: mocks.enabled }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.request }));
import { GET } from "../app/api/customer/order-notification-count/route";
afterEach(() => vi.unstubAllEnvs());
const countRequest = () => new Request("https://app.example.test/api/customer/order-notification-count");
const company = "00000000-0000-4000-8000-000000000001";
beforeEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); mocks.session.mockResolvedValue({ companyId: company, userId: "owner", workspaceRole: "owner" }); mocks.feature.mockReturnValue(true); mocks.enabled.mockReturnValue(true); mocks.request.mockResolvedValue([]); });
it("uses unprocessed company notifications so order management and the badge share one state", async () => {
  const notifications = [{ id: "new", notification_type: "new_order", processed_at: null }, { id: "confirmed", notification_type: "new_order", processed_at: "2026-12-01T00:00:00Z" }];
  mocks.request.mockImplementation(async (path: string) => {
    if (path.startsWith("store_order_change_events?")) return [];
    expect(path).toBe("company_notifications?select=id,notification_type&company_id=eq." + company + "&notification_type=eq.new_order&processed_at=is.null&limit=100");
    return notifications.filter(notification => !notification.processed_at);
  });
  const response = await GET(countRequest()); expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual({ count: 1, liveUpdates: true, historyV2: false, hasNewOrders: true, hasOrderChanges: false });
  notifications[0].processed_at = "2026-12-01T00:01:00Z"; expect(await (await GET(countRequest())).json()).toMatchObject({ count: 0 });
  expect(mocks.request.mock.calls.every(call => call.length === 1)).toBe(true);
});
it("caps counts without returning identifiers or changing any row", async () => {
  mocks.request.mockImplementation(async (path: string) => path.startsWith("store_order_change_events?") ? [] : Array.from({ length: 100 }, () => ({ id: "private-order" })));
  expect(await (await GET(countRequest())).json()).toEqual({ count: 100, liveUpdates: true, historyV2: false, hasNewOrders: false, hasOrderChanges: false });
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
it("uses the order permission when role permissions are on", async () => {
  vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "true");
  mocks.session.mockResolvedValue({ companyId: company, userId: "driver", workspaceRole: "driver", rolePermissionGroup: "delivery", rolePermissions: ["orders_fulfillment"] });
  expect((await GET(countRequest())).status).toBe(200);

  mocks.session.mockResolvedValue({ companyId: company, userId: "sales", workspaceRole: "sales", rolePermissionGroup: "sales", rolePermissions: ["sales_leads_map"] });
  expect((await GET(countRequest())).status).toBe(403);
});

it("only returns the company count to an active pilot employee without order permission", async () => {
  vi.stubEnv("FEATURE_ORDER_WEB_PUSH_COMPANY_IDS", company);
  vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "true");
  const driver = { companyId: company, userId: "driver", companyMemberId: "active-member", workspaceRole: "driver", rolePermissionGroup: "delivery", rolePermissions: ["delivery_app"] };
  mocks.session.mockResolvedValue(driver);
  mocks.request.mockResolvedValue([{ id: "private-order", notification_type: "new_order" }]);
  expect(await (await GET(countRequest())).json()).toEqual({ count: 1, hasNewOrders: true });
  const details = new Request("https://app.example.test/api/customer/order-notification-count?includeOrders=1");
  expect((await GET(details)).status).toBe(403);
  mocks.session.mockResolvedValue({ ...driver, companyMemberId: undefined });
  expect((await GET(countRequest())).status).toBe(403);
  mocks.session.mockResolvedValue(null);
  expect((await GET(new Request(countRequest(), { headers: { Cookie: "maju_store_session=synthetic" } }))).status).toBe(401);
  expect(mocks.request).toHaveBeenCalledTimes(1);
});
it("lists new-order notifications once, with scoped names and only five recent rows", async () => {
  const rows = Array.from({ length: 7 }, (_, index) => ({ id: `order-${index}`, notification_type: "new_order", customer_id: `customer-${index}`,
    created_at: "2026-12-01T01:00:00Z", read_at: null, processed_at: null }));
  mocks.request.mockImplementation(async (path: string) => {
    if (path.startsWith("store_order_change_events?")) return [];
    expect(path).toContain(`company_id=eq.${company}`);
    if (path.startsWith("normalized_customers?")) {
      expect(path).toContain("select=id,customer_name");
      expect(path).not.toContain("customer-5");
      return [{ id: "customer-0", customer_name: "합성 앱 매장" }];
    }
    expect(path).toContain("notification_type=eq.new_order");
    expect(path).toContain("processed_at=is.null");
    expect(path).toContain("order=created_at.desc,id.desc");
    expect(path).not.toMatch(/store_orders|link_id=|store_account_id=/);
    return rows;
  });
  const response = await GET(new Request("https://app.example.test/api/customer/order-notification-count?includeOrders=1&companyId=foreign"));
  const body = await response.json();
  expect(body.count).toBe(7); expect(body.orders).toHaveLength(5);
  expect(body.orders[0]).toEqual({ id: "order-0", notificationType: "new_order", subject: "합성 앱 매장", createdAt: "2026-12-01T01:00:00Z", readAt: null, processedAt: null });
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
    return [{ id: "notification", customer_id: "customer", created_at: "2026-12-01T00:00:00Z", read_at: null, processed_at: null }];
  });
  expect((await GET(request)).status).toBe(503);
});

it("requires opt-in plus exact company allowlist and sums unprocessed new and changed notifications once", async () => {
  vi.stubEnv("STORE_ORDER_HISTORY_V2_ENABLED", "true");
  vi.stubEnv("FEATURE_STORE_ORDER_HISTORY_V2_COMPANY_IDS", " " + company + " ");
  const rows = ["new_order", "order_changed"].map((type, index) => ({ id: "notification-" + index, notification_type: type,
    customer_id: null, created_at: "2026-12-02T01:00:00Z", read_at: null, processed_at: null }));
  mocks.request.mockImplementation(async (path: string) => {
    if (path.startsWith("store_order_change_events?")) return [];
    expect(path).toContain("notification_type=in.(new_order,order_changed)&processed_at=is.null");
    return rows;
  });
  const response = await GET(new Request("https://app.example.test/api/customer/order-notification-count?includeOrders=1"));
  expect(await response.json()).toMatchObject({ count: 2, historyV2: true,
    hasNewOrders: true, hasOrderChanges: true,
    orders: [{ notificationType: "new_order" }, { notificationType: "order_changed" }] });
  vi.stubEnv("FEATURE_STORE_ORDER_HISTORY_V2_COMPANY_IDS", company + "-foreign");
  mocks.request.mockImplementation(async (path: string) => {
    if (path.startsWith("store_order_change_events?")) return [];
    expect(path).toContain("notification_type=eq.new_order");
    return [];
  });
  expect(await (await GET(countRequest())).json()).toMatchObject({ count: 0, historyV2: false });
  vi.stubEnv("STORE_ORDER_HISTORY_V2_ENABLED", "false");
  vi.stubEnv("FEATURE_STORE_ORDER_HISTORY_V2_COMPANY_IDS", company);
  expect(await (await GET(countRequest())).json()).toMatchObject({ historyV2: false });
});
