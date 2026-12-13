import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), enabled: vi.fn(), save: vi.fn(), db: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.auth }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.enabled }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.db }));
vi.mock("@/application/storefront/save-customer-fixed-items", () => ({ saveCustomerFixedItems: mocks.save }));

import { PUT } from "../app/api/customer/fixed-items-import/route";

const request = () => new NextRequest("https://example.test/api/customer/fixed-items-import", {
  method: "PUT",
  body: JSON.stringify({ rows: [{ sourceRowNumber: 2, companyName: "합성유통", customerName: "합성매장", productCode: "P-001", defaultQuantity: "2" }] }),
});

describe("fixed item import route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.enabled.mockReturnValue(true);
    mocks.auth.mockResolvedValue({ ok: true, companyId: "company", customerSession: { companyName: "합성유통", workspaceRole: "owner" } });
    mocks.db.mockImplementation((path: string) => path.startsWith("normalized_customers?")
      ? [{ id: "store", customer_name: "합성매장" }]
      : [{ id: "product", product_code: "P-001" }]);
  });

  it("uses the session company and saves one full store list", async () => {
    const response = await PUT(request());
    expect(response.status).toBe(200);
    expect(mocks.db.mock.calls.every(([path]) => String(path).includes("company_id=eq.company"))).toBe(true);
    expect(mocks.save).toHaveBeenCalledWith({ companyId: "company", customerId: "store", items: [{ productId: "product", defaultQuantity: 2 }] });
  });

  it("keeps the feature default off and rejects non-managers", async () => {
    mocks.enabled.mockReturnValueOnce(false);
    expect((await PUT(request())).status).toBe(404);
    mocks.auth.mockResolvedValueOnce({ ok: true, companyId: "company", customerSession: { companyName: "합성유통", workspaceRole: "sales" } });
    expect((await PUT(request())).status).toBe(403);
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
