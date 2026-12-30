import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../lib/store", () => ({ supabaseRequest: mocks.request }));
vi.mock("../lib/ci-layout-fixtures", () => ({ ciLayoutProducts: [], isCiLayoutFixturesEnabled: () => false }));

import { listProductCatalogForAdmin } from "../lib/product-catalog-admin";
import { listProductSupplierDirectory } from "../lib/product-suppliers";

const COUNT = 1_250;
const tables: Record<string, Record<string, unknown>[]> = {
  product_catalog: Array.from({ length: COUNT }, (_, i) => ({ id: `p${i}`, canonical_name: `상품${i}`, purchase_product_name: `상품${i}`, is_active: true, purchase_price: i === 1 ? 0 : 12_000 })),
  supplier_product_matches: Array.from({ length: COUNT }, (_, i) => ({ match_status: "confirmed", product_catalog_id: `p${i}`, supplier_product_id: `s${i}`, purchase_to_sales_ratio: 1, conversion_confirmed: true })),
  supplier_products: Array.from({ length: COUNT }, (_, i) => ({ id: `s${i}`, supplier_id: i === 2 ? "none" : "v1", raw_name: `상품${i}`, latest_cost: 6_000, cost_confirmed: true })),
  product_suppliers: [{ id: "v1", name: "합성농산", is_active: true }, { id: "none", name: "기본 매입처", is_active: true }],
};

beforeEach(() => {
  // 운영 서버처럼 한 번에 최대 1,000행만 준다.
  mocks.request.mockImplementation(async (path: string) => {
    const query = new URLSearchParams(path.split("?")[1]);
    const offset = Number(query.get("offset") || 0);
    return (tables[path.split("?")[0]] || []).slice(offset, offset + Math.min(1_000, Number(query.get("limit") || 1_000)));
  });
});

describe("more than 1,000 products", () => {
  it("shows the supplier and current ledger price of every product", async () => {
    const items = await listProductCatalogForAdmin("company");
    expect(items).toHaveLength(COUNT);
    expect(items[COUNT - 1].supplierNames).toEqual(["합성농산"]);
    expect(items[0].purchasePrice).toBe(12_000);
    expect(items[0].minimumUnitCost).toBe(6_000);
    expect(items[1].purchasePrice).toBe(6_000);
    expect(items[2].supplierNames).toEqual([]);
  });

  it("counts every linked product on the supplier screen", async () => {
    const directory = await listProductSupplierDirectory("company");
    expect(directory.products).toHaveLength(COUNT);
    expect(directory.products.every((product) => product.matchedCatalogName)).toBe(true);
  });
});
