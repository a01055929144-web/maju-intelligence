import { expect, it, vi } from "vitest";
import { readCompanySetupReadiness } from "./readiness";

vi.mock("server-only", () => ({}));
const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/store", () => ({
  supabaseRequest: request,
  getCompanyLeadSearchRegions: async () => [],
  countCompanyLeadsInAdministrativeArea: vi.fn(),
}));

it.each([
  [false, [1], "sample", "no-territory"],
  [true, [], "sample", "no-days"],
  [true, [7], "sample", "no-days"],
  [true, [0], null, "no-settings"],
  [true, [2], "other", "no-settings"],
  [true, [0, 6], "sample", "ready"],
] as const)("checks delivery prerequisites %j %j %j", async (active, days, owner, expected) => {
  request.mockClear().mockImplementation(async (path: string) => {
    if (path.startsWith("delivery_territories?")) return active ? [{ id: "fixture" }] : [];
    if (path.startsWith("store_order_territory_rules?")) return [{ delivery_weekdays: days }];
    if (path.startsWith("store_order_settings?")) return owner ? [{ company_id: owner }] : [];
    return [];
  });
  expect((await readCompanySetupReadiness("sample")).deliverySetup).toBe(expected);
  for (const [path] of request.mock.calls) {
    if (/^(delivery_territories|store_order_)/.test(path)) expect(path).toContain("&company_id=eq.sample&");
    if (path.startsWith("store_order_territory_rules?")) {
      expect(path).toContain("delivery_territories!inner(id)");
      expect(path).toContain("delivery_territories.is_active=eq.true");
    }
  }
});
