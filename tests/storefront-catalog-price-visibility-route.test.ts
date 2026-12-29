import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ read: vi.fn(), member: vi.fn(), page: vi.fn(), memberEnabled: true, memberCompany: true }));
vi.mock("@/lib/pricing/storefront", () => ({ readStorefront: mocks.read }));
vi.mock("@/lib/pricing/storefront-catalog-read", () => ({ readStorefrontCatalogPage: mocks.page }));
vi.mock("@/lib/store/07-store-member-context", () => ({ getStoreOrderMemberContext: mocks.member }));
vi.mock("@/lib/auth", () => ({ storeMemberSessionEnabled: () => mocks.memberEnabled }));
vi.mock("@/lib/store/07-store-member-feature", () => ({ isStoreMemberCompanyAllowlisted: () => mocks.memberCompany }));
vi.mock("@/lib/pricing/feature", () => ({ priceSheetsEnabled: () => true }));
vi.mock("@/lib/pricing/store-order-feature", () => ({ storeOrderingEnabled: () => true }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: () => true }));
const { db } = vi.hoisted(() => ({ db: vi.fn() }));
vi.mock("@/lib/store", () => ({ supabaseRequest: db }));
import { POST } from "../app/api/storefront/catalog/route";

const companyId = "00000000-0000-4000-8000-000000000001";
const customerId = "20000000-0000-4000-8000-000000000001";
const member = { companyId, customerId, storeAccountId: "30000000-0000-4000-8000-000000000001", status: "active", role: "staff" };
const page = { page: 1, hasMore: false, marketPriceNotice: "", lines: [{ productId: "p", name: "합성 품목", price: 1200, priceIncludesTax: true, todayBasePrice: 1100, lastDispatch: { price: 1000, date: "2026-12-01" } }] };

function request() {
  return new NextRequest("https://store.example.test/api/storefront/catalog", { method: "POST", headers: { origin: "https://store.example.test" }, body: JSON.stringify({ token: "signed" }) });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.memberEnabled = true; mocks.memberCompany = true;
  mocks.read.mockResolvedValue({ companyId, customerId, marketPriceNotice: "" });
  mocks.member.mockResolvedValue(member);
  mocks.page.mockResolvedValue(page);
  vi.stubEnv("CATALOG_PRICE_VISIBILITY_ENABLED", "true");
  vi.stubEnv("FEATURE_CATALOG_PRICE_VISIBILITY_COMPANY_IDS", companyId);
});
afterEach(() => vi.unstubAllEnvs());

it("removes every catalog price source for the verified hidden-price store member", async () => {
  db.mockResolvedValue(false);
  const response = await POST(request());
  expect(response.status).toBe(200);
  expect((await response.json()).lines[0]).toMatchObject({ price: null, todayBasePrice: null, lastDispatch: null });
  expect(db).toHaveBeenCalledWith("rpc/catalog_price_visible_v1", expect.objectContaining({ method: "POST" }));
});

it("uses the server-verified store token scope even without a member session", async () => {
  mocks.member.mockResolvedValue(null);
  db.mockResolvedValue(false);
  const response = await POST(request());
  expect((await response.json()).lines[0].price).toBeNull();
  expect(db).toHaveBeenCalledWith("rpc/catalog_price_visible_v1", expect.objectContaining({ method: "POST" }));
});

it("fails closed without leaking catalog prices when member scope lookup errors", async () => {
  mocks.member.mockRejectedValue(new Error("session lookup failed"));
  db.mockRejectedValue(new Error("visibility lookup failed"));
  const response = await POST(request());
  expect((await response.json()).lines[0]).toMatchObject({ price: null, todayBasePrice: null, lastDispatch: null });
});
