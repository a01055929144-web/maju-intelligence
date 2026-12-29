import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  customer: vi.fn(),
  manage: vi.fn(),
  notFound: vi.fn(() => { throw new Error("not-found"); }),
}));

vi.mock("next/navigation", () => ({ notFound: mocks.notFound, redirect: vi.fn() }));
vi.mock("../lib/auth", () => ({
  getAdminSession: mocks.admin,
  getCustomerSession: mocks.customer,
  resolvePageCompanyId: () => "00000000-0000-4000-8000-000000000001",
}));
vi.mock("../domains/pricing/access", () => ({ canManagePriceSheets: mocks.manage }));
vi.mock("../lib/order-fulfillment-feature", () => ({ orderFulfillmentEnabled: () => true }));

import FulfillmentPage from "../app/orders/fulfillment/page";

const session = (workspaceRole: string, rolePermissions: string[]) => ({
  companyName: "합성 회사",
  name: "합성 담당자",
  rolePermissionGroup: workspaceRole === "sales" ? "sales" : "delivery",
  rolePermissions,
  workspaceRole,
});

describe("order fulfillment page role permissions", () => {
  beforeEach(() => {
    vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "true");
    mocks.admin.mockResolvedValue(null);
    mocks.manage.mockReturnValue(false);
    mocks.notFound.mockClear();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("opens for a delivery account with order permission", async () => {
    mocks.customer.mockResolvedValue(session("driver", ["orders_fulfillment"]));
    await expect(FulfillmentPage({})).resolves.toBeTruthy();
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it("blocks a legacy sales account when its order permission is removed", async () => {
    mocks.customer.mockResolvedValue(session("sales", ["sales_leads_map"]));
    await expect(FulfillmentPage({})).rejects.toThrow("not-found");
  });

  it("keeps the legacy driver page while role permissions are off", async () => {
    vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "false");
    mocks.customer.mockResolvedValue(session("driver", []));
    await expect(FulfillmentPage({})).resolves.toBeTruthy();
  });
});
