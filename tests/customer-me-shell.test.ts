import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  feature: vi.fn(() => true),
  settings: vi.fn(async () => ({ name: "최신 회사명" })),
  session: vi.fn(async () => ({
    companyId: "00000000-0000-4000-8000-000000000001",
    companyName: "세션 회사명",
    email: "owner@example.test",
    role: "owner",
    workspaceRole: "owner",
    workspaceType: "company"
  }))
}));

vi.mock("@/lib/auth", () => ({
  getCustomerSession: mocks.session,
  upgradeLegacyCustomerSession: vi.fn(async (session) => session)
}));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.feature }));
vi.mock("@/lib/store", () => ({ getCompanySettings: mocks.settings }));

beforeEach(() => vi.clearAllMocks());

it("returns shell permissions without waiting for the latest company-name query", async () => {
  const { GET } = await import("../app/api/customer/me/route");
  const response = await GET(new Request("https://example.test/api/customer/me", { headers: { "x-maju-shell": "1" } }));
  const body = await response.json();

  expect(response.status).toBe(200);
  expect(body).toMatchObject({ companyName: "세션 회사명", features: { companyMobileV1: true, pricing: true, storeOrdering: true } });
  expect(mocks.settings).not.toHaveBeenCalled();
});

it("keeps the full profile response on the latest company name", async () => {
  const { GET } = await import("../app/api/customer/me/route");
  const body = await (await GET(new Request("https://example.test/api/customer/me"))).json();

  expect(body.companyName).toBe("최신 회사명");
  expect(mocks.settings).toHaveBeenCalledOnce();
});

it("uses one set of customer-facing delivery terms outside the locked order inbox", () => {
  expect(readFileSync("app/dashboard/page.tsx", "utf8")).toContain('initialView === "course" ? "오늘 코스"');
  for (const file of [
    "components/customer-attachment-upload-panel.tsx",
    "components/map/customer-directory-view.tsx",
    "components/mobile-register-workspace.tsx",
    "components/mobile-delivery-proof-panel.tsx"
  ]) {
    expect(readFileSync(file, "utf8")).not.toContain("적재 위치");
  }
});
