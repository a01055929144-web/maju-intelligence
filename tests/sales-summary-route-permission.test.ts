import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), db: vi.fn(), sales: vi.fn(() => true) }));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.auth, scopeHasCapability: mocks.sales }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.db }));
import { GET } from "../app/api/customers/sales-summary/route";

const company = "00000000-0000-4000-8000-000000000001";
const request = () => GET(new NextRequest("https://synthetic.test/api/customers/sales-summary"));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ ok: true, companyId: company, customerSession: {
    rolePermissionGroup: "sales", rolePermissions: ["sales_leads_map", "cost_prices"], workspaceRole: "sales",
  } });
  mocks.db.mockResolvedValue([]);
});
afterEach(() => vi.unstubAllEnvs());

it("returns customer sales totals when the shared money permission is present", async () => {
  vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "true");
  const response = await request();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ summary: {} });
});

it("rejects customer sales totals before data access without the money permission", async () => {
  vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "true");
  mocks.auth.mockResolvedValue({ ok: true, companyId: company, customerSession: {
    rolePermissionGroup: "sales", rolePermissions: ["sales_leads_map"], workspaceRole: "sales",
  } });
  const response = await request();
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ message: "매출 금액을 볼 권한이 없습니다." });
  expect(mocks.db).not.toHaveBeenCalled();
});

it("keeps the legacy sales summary while role permissions are off", async () => {
  vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "false");
  mocks.auth.mockResolvedValue({ ok: true, companyId: company, customerSession: { workspaceRole: "sales" } });
  expect((await request()).status).toBe(200);
});
