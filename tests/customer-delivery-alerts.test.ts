import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn(), feature: vi.fn(), request: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ getCustomerSession: mocks.session }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.feature }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.request }));

import { GET } from "../app/api/customer/delivery-alerts/route";

const company = "00000000-0000-4000-8000-000000000001";
const ownOrder = "10000000-0000-4000-8000-000000000001";
const foreignOrder = "20000000-0000-4000-8000-000000000002";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.session.mockResolvedValue({ companyId: company, userId: "owner", workspaceRole: "owner" });
  mocks.feature.mockReturnValue(true);
});

it("returns only quantity-difference order ids that belong to the authenticated company", async () => {
  const partialOrder = "30000000-0000-4000-8000-000000000003";
  mocks.request.mockImplementation(async (path: string) => {
    if (path.startsWith("company_notifications?")) {
      expect(path).toContain("select=id,notification_type,customer_id,order_id,after_values,created_at");
      expect(path).toContain(`company_id=eq.${company}`);
      return [
        { id: "own", notification_type: "delivery_quantity_difference", customer_id: null, order_id: ownOrder, after_values: {}, created_at: "2026-12-12T00:00:00Z" },
        { id: "missing", notification_type: "delivery_quantity_difference", customer_id: null, order_id: null, after_values: {}, created_at: "2026-12-12T00:00:00Z" },
        { id: "foreign", notification_type: "delivery_quantity_difference", customer_id: null, order_id: foreignOrder, after_values: {}, created_at: "2026-12-12T00:00:00Z" },
        { id: "partial", notification_type: "delivery_partial", customer_id: null, order_id: partialOrder, after_values: {}, created_at: "2026-12-12T00:00:00Z" },
      ];
    }
    expect(path).toContain(`store_orders?company_id=eq.${company}`);
    expect(path).toContain(`id=in.(${ownOrder},${foreignOrder})`);
    return [{ id: ownOrder }];
  });

  const response = await GET();
  expect(response.status).toBe(200);
  expect((await response.json()).items.map((item: { id: string; orderId: string | null }) => [item.id, item.orderId])).toEqual([
    ["own", ownOrder], ["missing", null], ["foreign", null], ["partial", null],
  ]);
});

it("rejects a role without order permission before reading notifications", async () => {
  mocks.session.mockResolvedValue({ companyId: company, userId: "member", workspaceRole: "member" });
  expect((await GET()).status).toBe(403);
  expect(mocks.request).not.toHaveBeenCalled();
});
