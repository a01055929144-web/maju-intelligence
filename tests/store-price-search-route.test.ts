import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mock = vi.hoisted(() => ({ flag: vi.fn(), member: vi.fn(), accounts: vi.fn(), store: vi.fn(), catalog: vi.fn(), share: vi.fn(), db: vi.fn() }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mock.flag }));
vi.mock("@/lib/store/07-store-member-context", () => ({ getStoreMemberContext: mock.member }));
vi.mock("@/lib/store/07-store-portal", () => ({ listStorePortalAccounts: mock.accounts }));
vi.mock("@/lib/store/07-store-activity", () => ({ recordStoreActivity: async () => undefined }));
vi.mock("@/lib/pricing/storefront", () => ({ readStorefront: mock.store }));
vi.mock("@/lib/pricing/storefront-catalog-read", () => ({ readStorefrontCatalogPage: mock.catalog }));
vi.mock("@/lib/pricing/document-share", () => ({ readPublicDocument: mock.share }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mock.db }));
import { GET } from "../app/api/store/price-search/route";

const companyId = "00000000-0000-4000-8000-000000000001";
const storeAccountId = "00000000-0000-4000-8000-000000000002";
const customerId = "00000000-0000-4000-8000-000000000003";
const request = (extra: Record<string, string> = {}) => GET(new NextRequest(
  `https://example.test/api/store/price-search?${new URLSearchParams({ companyId, storeAccountId, kind: "sheet", document: "issued-link", ...extra })}`,
));
beforeEach(() => {
  vi.resetAllMocks();
  mock.flag.mockReturnValue(true);
  mock.member.mockResolvedValue({ companyId, storeAccountId });
  mock.db.mockResolvedValue([{ customer_id: customerId }]);
  mock.accounts.mockResolvedValue([{ companyId, storeAccountId, documents: [
    { href: "/store#link.secret", kind: "sheet", industry: "식자재", canOrder: true, validUntil: "2099-01-01" },
    { href: "/pricing-document#quote.secret", kind: "quote", industry: "외식", validUntil: "2099-01-01" },
  ], businessType: "유통" }]);
});
afterEach(() => vi.unstubAllEnvs());

it("removes prices and recent dispatch from the verified store search when its catalog is hidden", async () => {
  vi.stubEnv("CATALOG_PRICE_VISIBILITY_ENABLED", "true");
  vi.stubEnv("FEATURE_CATALOG_PRICE_VISIBILITY_COMPANY_IDS", companyId);
  mock.db.mockImplementation(async (path: string) => path === "rpc/catalog_price_visible_v1" ? false : [{ customer_id: customerId }]);
  const store = { companyId, customerId, companyName: "합성 공급사" };
  mock.store.mockResolvedValue(store);
  mock.catalog.mockResolvedValue({ lines: [{ productId: "1", name: "양파", spec: "10kg", unit: "박스", price: 11000,
    lastDispatch: { price: 9800, date: "2026-11-12" } }], hasMore: false });
  const result = await request({ kind: "catalog" });
  expect(await result.json()).toMatchObject({ rows: [{ name: "양파", price: null, recent: null }] });
  expect(mock.db).toHaveBeenCalledWith("rpc/catalog_price_visible_v1", expect.objectContaining({ method: "POST" }));
});

it("rejects disabled, unrelated store, and out-of-scope document reads", async () => {
  mock.flag.mockReturnValueOnce(false);
  expect((await request()).status).toBe(404);
  expect(mock.member).not.toHaveBeenCalled();
  mock.member.mockResolvedValueOnce(null);
  expect((await request()).status).toBe(404);
  expect(mock.accounts).not.toHaveBeenCalled();
  expect((await request({ storeAccountId: companyId })).status).toBe(404);
  expect((await request({ document: "issued-other" })).status).toBe(404);
  expect(mock.store).not.toHaveBeenCalled();
  expect(mock.share).not.toHaveBeenCalled();
});

it("uses only verified order-link prices and returns its stored publication time", async () => {
  mock.store.mockResolvedValue({ companyId, customerId, companyName: "합성 공급사", publishedAt: "2026-12-03T15:00:00.000Z", priceAvailable: true, lines: [
    { key: "1", name: "양파", category: "농산 > 채소", spec: "10kg", unit: "박스", unitPrice: 11000, cost: 4000 },
    { key: "2", name: "대파", spec: "1kg", unit: "단", unitPrice: 2000 },
  ] });
  const result = await request({ q: "10kg" });
  expect(result.status).toBe(200);
  expect(mock.store).toHaveBeenCalledExactlyOnceWith("link.secret");
  expect(await result.json()).toEqual({ rows: [{ id: "1", name: "양파", category: "농산 > 채소", spec: "10kg", unit: "박스", price: 11000, recent: null, source: "sheet" }],
    hasMore: false, supplierName: "합성 공급사", industry: "식자재", publishedAt: "2026-12-03T15:00:00.000Z", source: "sheet" });
});

it("finds an issued price row by its verified category", async () => {
  mock.store.mockResolvedValue({ companyId, customerId, companyName: "합성 공급사", priceAvailable: true, lines: [
    { key: "1", name: "상추", category: "농산 > 채소", spec: "1kg", unit: "봉", unitPrice: 3000 },
    { key: "2", name: "우유", category: "축산 > 유제품", spec: "1L", unit: "개", unitPrice: 2000 },
  ] });
  const result = await request({ q: "채소" });
  expect((await result.json()).rows).toEqual([
    { id: "1", name: "상추", category: "농산 > 채소", spec: "1kg", unit: "봉", price: 3000, recent: null, source: "sheet" },
  ]);
});

it("keeps recent dispatch separate from the price and within the selected account", async () => {
  const store = { companyId, customerId, companyName: "합성 공급사", marketPriceNotice: "" };
  mock.store.mockResolvedValue(store);
  mock.catalog.mockResolvedValue({ lines: [
    { productId: "1", name: "양파", category: "농산 > 채소", spec: "10kg", unit: "박스", price: null, lastDispatch: { price: 9800, date: "2026-11-12" } },
  ], hasMore: false });
  const result = await request({ kind: "catalog", q: "10kg" });
  expect(mock.catalog).toHaveBeenCalledWith(store, 1, "10kg", true);
  expect(await result.json()).toMatchObject({ supplierName: "합성 공급사", industry: "유통", source: "catalog",
    rows: [{ category: "농산 > 채소", price: null, recent: { price: 9800, date: "2026-11-12" }, source: "catalog" }] });
});

it("uses the verified public quote projection with its stored publication time", async () => {
  mock.share.mockResolvedValue({ document: { expired: true, companyName: "합성 견적 공급사", industry: "외식", publishedAt: "2026-12-02T00:00:00.000Z", lines: [{ displayName: "합성 품목", spec: "", unit: "", price: 1000 }] } });
  const result = await request({ kind: "quote", document: "shared-quote" });
  expect(mock.share).toHaveBeenCalledWith("quote.secret", `store-price-search:${storeAccountId}`);
  expect(await result.json()).toMatchObject({ supplierName: "합성 견적 공급사", industry: "외식", publishedAt: "2026-12-02T00:00:00.000Z", source: "quote",
    rows: [{ price: null, source: "quote" }] });
});

it("rejects an issued or catalog link bound to another store in the same supplier", async () => {
  mock.store.mockResolvedValue({ companyId, customerId: "00000000-0000-4000-8000-000000000099", companyName: "합성 공급사", priceAvailable: true, lines: [] });
  expect((await request()).status).toBe(404);
  expect((await request({ kind: "catalog" })).status).toBe(404);
  expect(mock.catalog).not.toHaveBeenCalled();
});
