import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn(), feature: vi.fn(), enabled: vi.fn(), request: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ getCustomerSession: mocks.session }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.feature }));
vi.mock("@/lib/pricing/feature", () => ({ priceSheetsEnabled: mocks.enabled }));
vi.mock("@/lib/pricing/store-order-feature", () => ({ storeOrderingEnabled: mocks.enabled }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.request }));
import { GET } from "../app/api/customer/order-notification-count/route";
import { markNewOrderNotificationProcessed } from "../lib/store/07-company-notifications";

const company = "00000000-0000-4000-8000-000000000001";
beforeEach(() => {
  vi.resetAllMocks();
  mocks.session.mockResolvedValue({ companyId: company, userId: "owner", workspaceRole: "owner" });
  mocks.feature.mockReturnValue(true); mocks.enabled.mockReturnValue(true);
  mocks.request.mockResolvedValue([]);
});

it("reads only the authenticated company's pending new-order notifications and returns no identifiers", async () => {
  mocks.request.mockResolvedValue([{ id: "private-notification", after_values: { phone: "private-contact" } }]);
  const response = await GET();
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual({ count: 1 });
  expect(mocks.request).toHaveBeenCalledWith(`company_notifications?select=id&company_id=eq.${company}&notification_type=eq.new_order&processed_at=is.null&limit=100`);
  expect(mocks.request.mock.calls[0]).toHaveLength(1); // read only
});

it("decreases after the existing confirmation helper processes that company's order, keeping other types and companies isolated", async () => {
  const rows = [
    { id: "a", company, order: "o1", type: "new_order", read: true, processed: false },
    { id: "b", company, order: "o2", type: "new_order", read: false, processed: false },
    { id: "foreign", company: "other", order: "o1", type: "new_order", read: false, processed: false },
    { id: "profile", company, order: "o1", type: "store_profile_changed", read: false, processed: false },
  ];
  mocks.request.mockImplementation(async (path: string, options?: { method?: string; body?: string }) => {
    const params = new URL(path, "https://synthetic.test/").searchParams;
    const own = rows.filter(row => `eq.${row.company}` === params.get("company_id") && `eq.${row.type}` === params.get("notification_type") && !row.processed);
    if (options?.method === "PATCH") {
      expect(JSON.parse(options.body || "{}")).toHaveProperty("processed_at");
      own.filter(row => `eq.${row.order}` === params.get("order_id")).forEach(row => { row.processed = true; });
      return undefined;
    }
    return own.map(row => ({ id: row.id }));
  });
  expect(await (await GET()).json()).toEqual({ count: 2 }); // reading alone is not order confirmation
  await markNewOrderNotificationProcessed(company, "o1");
  expect(await (await GET()).json()).toEqual({ count: 1 });
  expect(rows.find(row => row.id === "foreign")?.processed).toBe(false);
  expect(rows.find(row => row.id === "profile")?.processed).toBe(false);
});

it("denies unauthenticated and driver access before querying", async () => {
  mocks.session.mockResolvedValue(null);
  expect((await GET()).status).toBe(401);
  mocks.session.mockResolvedValue({ companyId: company, userId: "driver", workspaceRole: "driver" });
  expect((await GET()).status).toBe(403);
  expect(mocks.request).not.toHaveBeenCalled();
});

it("preserves global and company feature gates and allows the existing sales read role", async () => {
  mocks.enabled.mockReturnValue(false);
  expect((await GET()).status).toBe(404);
  mocks.enabled.mockReturnValue(true); mocks.feature.mockReturnValue(false);
  expect((await GET()).status).toBe(404);
  expect(mocks.request).not.toHaveBeenCalled();
  mocks.feature.mockReturnValue(true);
  mocks.session.mockResolvedValue({ companyId: "company-b", userId: "sales", workspaceRole: "sales" });
  expect(await (await GET()).json()).toEqual({ count: 0 });
  expect(mocks.request.mock.calls[0][0]).toContain("company_id=eq.company-b");
});

it("caps at 100 for the 99+ badge and reports database failure without a false zero or raw error", async () => {
  mocks.request.mockResolvedValue(Array.from({ length: 100 }, (_, i) => ({ id: String(i) })));
  expect(await (await GET()).json()).toEqual({ count: 100 });
  mocks.request.mockRejectedValue(new Error("private database details"));
  const response = await GET();
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ message: "새 주문 알림을 불러오지 못했습니다." });
});
