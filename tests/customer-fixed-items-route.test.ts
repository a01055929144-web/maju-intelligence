import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const scope = vi.hoisted(() => ({ capable: true }));
const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/store", () => ({ supabaseRequest: request }));
vi.mock("@/lib/auth", () => ({
  getRequestAuthScope: vi.fn(async () => ({ ok: true, companyId: "company-1" })),
  scopeHasCapability: () => scope.capable
}));
import { PUT } from "@/app/api/customers/fixed-items/route";

const id = "00000000-0000-0000-0000-000000000101";
const put = (body: unknown, origin = "http://maju.test") => PUT(new NextRequest("http://maju.test/api/customers/fixed-items", { method: "PUT", headers: { origin }, body: JSON.stringify(body) }));
const valid = { customerId: id, companyId: "someone-else", items: [{ productId: id, defaultQuantity: 2 }] };

describe("PUT /api/customers/fixed-items", () => {
  beforeEach(() => { scope.capable = true; request.mockReset(); vi.stubEnv("FEATURE_CUSTOMER_FIXED_ITEMS_COMPANY_IDS", "company-1"); });
  it("saves under the session company, not the requested one", async () => {
    expect((await put(valid)).status).toBe(200);
    expect(JSON.parse(request.mock.calls[0][1].body)).toMatchObject({ p_company: "company-1", p_customer: id });
  });
  it("writes nothing when off, unauthorized, cross-origin or invalid", async () => {
    vi.stubEnv("FEATURE_CUSTOMER_FIXED_ITEMS_COMPANY_IDS", "");
    expect((await put(valid)).status).toBe(404);
    vi.stubEnv("FEATURE_CUSTOMER_FIXED_ITEMS_COMPANY_IDS", "company-1");
    scope.capable = false;
    expect((await put(valid)).status).toBe(403);
    scope.capable = true;
    expect((await put(valid, "http://evil.test")).status).toBe(403);
    expect((await put({ ...valid, items: [{ productId: id, defaultQuantity: -1 }] })).status).toBe(400);
    expect(request).not.toHaveBeenCalled();
  });
});
