import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  customer: vi.fn(),
  manage: vi.fn(),
  notFound: vi.fn(() => { throw new Error("not-found"); }),
}));

vi.mock("next/navigation", () => ({ notFound: mocks.notFound, redirect: vi.fn() }));
vi.mock("../lib/auth", () => ({ getCustomerSession: mocks.customer }));
vi.mock("../domains/pricing/access", () => ({ canManagePriceSheets: mocks.manage }));
vi.mock("../lib/order-push", () => ({ orderPushEnabled: () => true }));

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

  it("keeps legacy sales access while role permissions are off", async () => {
    vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "false");
    mocks.customer.mockResolvedValue(session("sales", []));
    await expect(OrderNotificationsPage()).resolves.toBeTruthy();
  });
});
