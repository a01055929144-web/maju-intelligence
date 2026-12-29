import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  customer: vi.fn(),
  manage: vi.fn(),
  notFound: vi.fn(() => { throw new Error("not-found"); }),
}));

vi.mock("next/navigation", () => ({ notFound: mocks.notFound, redirect: vi.fn() }));
vi.mock("../lib/auth", () => ({ getCustomerSession: mocks.customer }));
vi.mock("../domains/pricing/access", () => ({ canManagePriceSheets: mocks.manage }));
vi.mock("server-only", () => ({}));
vi.mock("../lib/feature-flags", () => ({ isFeatureEnabled: () => true }));

import OrderNotificationsPage from "../app/orders/notifications/page";

const session = (workspaceRole: string, rolePermissions: string[]) => ({
  companyId: "00000000-0000-4000-8000-000000000001",
  companyName: "합성 회사",
  rolePermissionGroup: workspaceRole === "sales" ? "sales" : "delivery",
  rolePermissions,
  workspaceRole,
});

describe("order push page role permissions", () => {
  beforeEach(() => {
    vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "true");
    vi.stubEnv("FEATURE_ORDER_WEB_PUSH_COMPANY_IDS", "00000000-0000-4000-8000-000000000001");
    mocks.manage.mockReturnValue(false);
    mocks.notFound.mockClear();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("opens for an active order permission", async () => {
    mocks.customer.mockResolvedValue(session("driver", ["orders_fulfillment"]));
    await expect(OrderNotificationsPage()).resolves.toBeTruthy();
  });

  it("blocks a legacy sales role when order permission is removed", async () => {
    mocks.customer.mockResolvedValue(session("sales", ["sales_leads_map"]));
    await expect(OrderNotificationsPage()).rejects.toThrow("not-found");
  });

  it("lets an active staff member without order permission open push settings", async () => {
    mocks.customer.mockResolvedValue({ ...session("driver", ["delivery_app"]), userId: "driver", companyMemberId: "active-member" });
    await expect(OrderNotificationsPage()).resolves.toBeTruthy();
  });

  it("keeps legacy sales access while role permissions are off", async () => {
    vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "false");
    mocks.customer.mockResolvedValue(session("sales", []));
    await expect(OrderNotificationsPage()).resolves.toBeTruthy();
  });
});
