import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  customer: vi.fn(),
  manage: vi.fn(),
  capability: vi.fn(),
  notFound: vi.fn(() => { throw new Error("not-found"); }),
}));

vi.mock("next/navigation", () => ({ notFound: mocks.notFound, redirect: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../lib/auth", () => ({
  getAdminSession: mocks.admin,
  getCustomerSession: mocks.customer,
  customerHasCapability: mocks.capability,
  resolvePageCompanyId: () => "00000000-0000-4000-8000-000000000001",
}));
vi.mock("../domains/pricing/access", () => ({ canManagePriceSheets: mocks.manage }));
vi.mock("../lib/feature-flags", () => ({ isFeatureEnabled: () => true }));
vi.mock("../lib/pricing/feature", () => ({ priceSheetsEnabled: () => true }));
vi.mock("../lib/pricing/store-order-feature", () => ({ storeOrderingEnabled: () => true }));
vi.mock("../lib/order-fulfillment-feature", () => ({ orderFulfillmentEnabled: () => false }));
vi.mock("../lib/order-list-export-feature", () => ({ orderListExportEnabled: () => false }));

import OrdersPage from "../app/orders/page";

const session = (workspaceRole: string, rolePermissions: string[]) => ({
  companyName: "합성 회사",
  name: "합성 담당자",
  rolePermissionGroup: workspaceRole === "owner" ? "owner" : workspaceRole === "sales" ? "sales" : "delivery",
  rolePermissions,
  workspaceRole,
});

describe("orders page role permissions", () => {
  beforeEach(() => {
    vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "true");
    mocks.admin.mockResolvedValue(null);
    mocks.manage.mockReturnValue(false);
    mocks.capability.mockReturnValue(false);
    mocks.notFound.mockClear();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("opens the order list for a delivery account with order permission without exposing confirm", async () => {
    mocks.customer.mockResolvedValue(session("driver", ["orders_fulfillment"]));
    const page = await OrdersPage({});
    const workspace = page.props.children.props.children;
    expect(workspace.props.canConfirm).toBe(false);
    expect(workspace.props.canManageSales).toBe(false);
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it.each([
    [undefined, undefined],
    ["00000000-0000-4000-8000-0000000000aa", "00000000-0000-4000-8000-0000000000aa"],
    [["first", "second"], ""],
  ])("forwards linked order input only after the existing page permission check (%s)", async (orderId, expected) => {
    mocks.customer.mockResolvedValue(session("driver", ["orders_fulfillment"]));
    const page = await OrdersPage({ searchParams: Promise.resolve({ orderId }) });
    expect(page.props.children.props.children.props.initialOrderId).toBe(expected);
    expect(page.props.children.props.children.props.canConfirm).toBe(false);
    mocks.customer.mockResolvedValue(session("sales", []));
    await expect(OrdersPage({ searchParams: Promise.resolve({ orderId }) })).rejects.toThrow("not-found");
  });

  it("blocks a legacy sales account when its role permission removes orders", async () => {
    mocks.customer.mockResolvedValue(session("sales", []));
    await expect(OrdersPage({})).rejects.toThrow("not-found");
  });

  it("shows only the permission notice for an active push recipient without order access", async () => {
    const companyId = "00000000-0000-4000-8000-000000000001";
    vi.stubEnv("FEATURE_ORDER_WEB_PUSH_COMPANY_IDS", companyId);
    mocks.customer.mockResolvedValue({ ...session("driver", ["delivery_app"]), companyId, userId: "driver", companyMemberId: "active-member" });
    const page = await OrdersPage({ searchParams: Promise.resolve({ orderId: "hidden-order" }) });
    expect(page.props.children.props.children).toBe("주문 관리 권한이 없습니다.");
  });

  it("lets an owner with order permission view and confirm", async () => {
    mocks.manage.mockReturnValue(true);
    mocks.capability.mockImplementation((_session, capability) => capability === "manage_sales");
    mocks.customer.mockResolvedValue(session("owner", ["orders_fulfillment"]));
    const page = await OrdersPage({});
    expect(page.props.children.props.children.props.canConfirm).toBe(true);
    expect(page.props.children.props.children.props.canManageSales).toBe(true);
  });
});
