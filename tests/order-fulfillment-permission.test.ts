import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), capability: vi.fn(), dispatch: vi.fn(), overview: vi.fn(), read: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.auth, scopeHasCapability: mocks.capability }));
vi.mock("@/domains/pricing/access", () => ({ canManagePriceSheets: (session: { workspaceRole?: string }) => ["owner", "manager"].includes(session.workspaceRole || "") }));
vi.mock("@/lib/order-fulfillment-feature", () => ({ orderFulfillmentEnabled: () => true }));
vi.mock("@/lib/order-fulfillment-read", () => ({ readOrderFulfillmentOverview: mocks.overview, readOrderFulfillment: mocks.read }));
vi.mock("@/lib/order-fulfillment-dispatch", () => ({ dispatchStoreOrders: mocks.dispatch }));

import { GET, POST } from "../app/api/orders/fulfillment/route";

const companyId = "00000000-0000-4000-8000-000000000001";
const orderId = "00000000-0000-4000-8000-0000000000aa";
const key = "00000000-0000-4000-8000-0000000000bb";
const get = () => GET(new NextRequest("https://example.test/api/orders/fulfillment"));
const post = () => POST(new NextRequest("https://example.test/api/orders/fulfillment", {
  method: "POST", body: JSON.stringify({ orderIds: [orderId], idempotencyKey: key }),
}));
const session = (workspaceRole: string, rolePermissions?: string[]) => ({
  ok: true, companyId, role: "customer", customerSession: {
    name: "합성 담당자", userId: "user-1", workspaceRole,
    rolePermissionGroup: rolePermissions ? "delivery" : undefined, rolePermissions,
  },
});

describe("order fulfillment role permission", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.capability.mockReturnValue(true);
    mocks.overview.mockResolvedValue({ deliveryDate: "2026-12-02" });
    mocks.read.mockResolvedValue([]);
    mocks.dispatch.mockResolvedValue([]);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("keeps a delivery account read-only when role permissions are on", async () => {
    vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "true");
    mocks.auth.mockResolvedValue(session("driver", ["orders_fulfillment"]));
    mocks.capability.mockReturnValue(false);
    expect((await get()).status).toBe(200);
    expect((await post()).status).toBe(403);
    expect(mocks.dispatch).not.toHaveBeenCalled();

    mocks.auth.mockResolvedValue(session("owner", ["orders_fulfillment", "sales_leads_map"]));
    mocks.capability.mockReturnValue(true);
    expect((await post()).status).toBe(200);

    mocks.auth.mockResolvedValue(session("sales", ["sales_leads_map"]));
    expect((await get()).status).toBe(403);
    expect((await post()).status).toBe(403);
    expect(mocks.dispatch).toHaveBeenCalledTimes(1);
  });

  it("keeps the legacy role checks while role permissions are off", async () => {
    vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "false");
    mocks.auth.mockResolvedValue(session("driver"));
    mocks.capability.mockReturnValue(false);
    expect((await get()).status).toBe(200);
    expect((await post()).status).toBe(403);

    mocks.auth.mockResolvedValue(session("owner"));
    mocks.capability.mockReturnValue(true);
    expect((await post()).status).toBe(200);
  });
});
