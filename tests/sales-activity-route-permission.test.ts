import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), db: vi.fn(), sales: vi.fn(() => true) }));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.auth, scopeHasCapability: mocks.sales }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.db }));
import { GET } from "../app/api/customers/[id]/sales-activity/route";

const company = "00000000-0000-4000-8000-000000000001";
const customer = "10000000-0000-4000-8000-000000000001";
const request = () => GET(new NextRequest(`https://synthetic.test/api/customers/${customer}/sales-activity`), {
  params: Promise.resolve({ id: customer }),
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ ok: true, companyId: company, customerSession: {
    rolePermissionGroup: "sales", rolePermissions: ["sales_leads_map", "cost_prices"], workspaceRole: "sales",
  } });
  mocks.db.mockResolvedValue([]);
});
afterEach(() => vi.unstubAllEnvs());

it("returns sales amounts when the shared money permission is present", async () => {
  vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "true");
  const response = await request();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ products: [], history: [] });
});

it("rejects amount reads before data access when the money permission is removed", async () => {
  vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "true");
  mocks.auth.mockResolvedValue({ ok: true, companyId: company, customerSession: {
    rolePermissionGroup: "sales", rolePermissions: ["sales_leads_map"], workspaceRole: "sales",
  } });
  const response = await request();
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ message: "거래 금액을 볼 권한이 없습니다." });
  expect(mocks.db).not.toHaveBeenCalled();
});

it("keeps the legacy sales path while role permissions are off", async () => {
  vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "false");
  mocks.auth.mockResolvedValue({ ok: true, companyId: company, customerSession: { workspaceRole: "sales" } });
  expect((await request()).status).toBe(200);
});
