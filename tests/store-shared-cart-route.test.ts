vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ db: vi.fn(), read: vi.fn(), member: vi.fn() }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.db }));
vi.mock("@/lib/pricing/storefront", () => ({ readStorefront: mocks.read }));
vi.mock("@/lib/store/07-store-member-context", () => ({ getStoreOrderMemberContextForCompany: mocks.member }));

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST, PUT } from "../app/api/storefront/cart/route";

const company = "00000000-0000-4000-8000-000000000001";
const account = "00000000-0000-4000-8000-000000000002";
const product = "00000000-0000-4000-8000-000000000003";
const user = "00000000-0000-4000-8000-000000000004";

function request(method: "POST" | "PUT", body: Record<string, unknown>) {
  return new NextRequest("https://store.example.test/api/storefront/cart", { method,
    headers: { origin: "https://store.example.test" }, body: JSON.stringify({ token: "signed", ...body }) });
}

describe("CC29-06 shared cart route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("FEATURE_STORE_SHARED_CART_COMPANY_IDS", company);
    mocks.read.mockResolvedValue({ companyId: company, customerId: "customer", lines: [{ productId: product, promotionId: null }] });
    mocks.member.mockResolvedValue({ companyId: company, customerId: "customer", storeAccountId: account,
      authUserId: user, memberId: "member", status: "active", role: "staff" });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("is fail-closed when the flag is off or active membership is absent", async () => {
    vi.stubEnv("FEATURE_STORE_SHARED_CART_COMPANY_IDS", "");
    expect((await POST(request("POST", {}))).status).toBe(403);
    expect(mocks.db).not.toHaveBeenCalled();
    vi.stubEnv("FEATURE_STORE_SHARED_CART_COMPANY_IDS", company);
    mocks.member.mockResolvedValue(null);
    expect((await POST(request("POST", {}))).status).toBe(403);
    expect(mocks.db).not.toHaveBeenCalled();
  });

  it("reads only the verified company, store account, and auth user scope", async () => {
    mocks.db.mockResolvedValue([{ product_id: product, promotion_id: null, quantity: 3, updated_at: "2026-12-02T00:00:00Z",
      updated_by_member_id: "member", updated_by_name: "김점주" }]);
    const response = await POST(request("POST", { companyId: "forged", storeAccountId: "forged" }));
    expect(response.status).toBe(200);
    expect(mocks.db).toHaveBeenCalledWith("rpc/store_order_cart_lines_v2", expect.objectContaining({ body: JSON.stringify({
      p_company: company, p_account: account, p_user: user,
    }) }));
    expect(await response.json()).toMatchObject({ lines: [{ productId: product, quantity: 3, updatedByName: "김점주" }] });
  });

  it("passes the observed timestamp and returns a conflict without overwriting", async () => {
    mocks.db.mockResolvedValue({ conflict: true, quantity: 5, updatedAt: "2026-12-02T00:01:00Z", updatedByName: "이직원" });
    const response = await PUT(request("PUT", { productId: product, promotionId: null, quantity: 4,
      expectedUpdatedAt: "2026-12-02T00:00:00Z" }));
    expect(response.status).toBe(200);
    expect(mocks.db).toHaveBeenCalledWith("rpc/save_store_order_cart_line_v2", expect.objectContaining({ body: JSON.stringify({
      p_company: company, p_account: account, p_user: user, p_product: product, p_promotion: null,
      p_quantity: 4, p_expected_updated_at: "2026-12-02T00:00:00Z",
    }) }));
    expect(await response.json()).toMatchObject({ conflict: true, quantity: 5, updatedByName: "이직원" });
  });
});
