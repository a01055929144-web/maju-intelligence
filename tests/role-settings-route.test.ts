import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), db: vi.fn() }));
vi.mock("@/lib/auth", () => ({ customerHasCapability: vi.fn(), getCustomerSession: mocks.auth }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.db }));
import { GET, POST } from "../app/api/customer/role-settings/route";

afterEach(() => vi.unstubAllEnvs());

it("keeps role settings read and write dark while the feature is off", async () => {
  vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "false");

  expect((await GET()).status).toBe(404);
  expect((await POST(new NextRequest("http://localhost/api/customer/role-settings", {
    method: "POST",
    body: JSON.stringify({ groupKey: "owner", targetUserIds: ["00000000-0000-4000-8000-000000000001"] })
  }))).status).toBe(404);
  expect(mocks.auth).not.toHaveBeenCalled();
  expect(mocks.db).not.toHaveBeenCalled();
});
