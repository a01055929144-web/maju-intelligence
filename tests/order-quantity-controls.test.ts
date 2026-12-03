import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ session: vi.fn(), feature: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ getCustomerSession: mocks.session }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.feature }));
import { GET } from "../app/api/customer/order-quantity-controls/route";
import { orderQuantityStepperEnabled } from "../lib/order-quantity-stepper-feature";

const company = "00000000-0000-4000-8000-000000000001";
beforeEach(() => {
  vi.resetAllMocks(); mocks.session.mockResolvedValue({ companyId: company, userId: "owner", workspaceRole: "owner" });
  mocks.feature.mockReturnValue(true); vi.stubEnv("FEATURE_ORDER_QUANTITY_STEPPER_COMPANY_IDS", "");
});
afterEach(() => vi.unstubAllEnvs());
it("defaults OFF, ignores global ON and enables only the exact allowlisted company", async () => {
  vi.stubEnv("FEATURE_ORDER_QUANTITY_STEPPER", "true");
  expect(await (await GET()).json()).toEqual({ enabled: false });
  vi.stubEnv("FEATURE_ORDER_QUANTITY_STEPPER_COMPANY_IDS", ` ${company} `);
  const response = await GET(); expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual({ enabled: true });
  expect(orderQuantityStepperEnabled(company + "0")).toBe(false);
  expect(orderQuantityStepperEnabled("")).toBe(false);
  mocks.session.mockResolvedValue({ companyId: "other", userId: "owner", workspaceRole: "owner" });
  expect(await (await GET()).json()).toEqual({ enabled: false });
});
it("rejects anonymous/read-only roles and keeps controls OFF when ordering is unavailable", async () => {
  mocks.session.mockResolvedValueOnce(null); expect((await GET()).status).toBe(401);
  for (const workspaceRole of ["sales", "driver", "member"]) {
    mocks.session.mockResolvedValueOnce({ companyId: company, userId: "reader", workspaceRole });
    expect((await GET()).status).toBe(403);
  }
  vi.stubEnv("FEATURE_ORDER_QUANTITY_STEPPER_COMPANY_IDS", company); mocks.feature.mockReturnValue(false);
  expect(await (await GET()).json()).toEqual({ enabled: false });
});
it("requires the order permission from owners when role permissions are on", async () => {
  vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "true");
  mocks.session.mockResolvedValue({ companyId: company, userId: "owner", workspaceRole: "owner", rolePermissionGroup: "owner", rolePermissions: [] });
  expect((await GET()).status).toBe(403);

  mocks.session.mockResolvedValue({ companyId: company, userId: "owner", workspaceRole: "owner", rolePermissionGroup: "owner", rolePermissions: ["orders_fulfillment"] });
  expect((await GET()).status).toBe(200);
});
