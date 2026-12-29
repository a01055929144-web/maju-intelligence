import { afterEach, beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => vi.fn());
vi.mock("../lib/store", () => ({ supabaseRequest: db }));
import { withCatalogPriceVisibility } from "../lib/pricing/catalog-price-visibility-feature";

const output = { title: "단가표", lines: [{ displayName: "품목", price: 1200 as number | null, salesPriceDirection: "up" }] };
const hidden = { title: "단가표", lines: [{ displayName: "품목", price: null }] };

beforeEach(() => {
  db.mockReset();
  vi.stubEnv("CATALOG_PRICE_VISIBILITY_ENABLED", "true");
  vi.stubEnv("FEATURE_CATALOG_PRICE_VISIBILITY_COMPANY_IDS", "company");
});
afterEach(() => vi.unstubAllEnvs());

it("removes prices and price direction for a hidden catalog, reading only this company's row", async () => {
  db.mockResolvedValue([{ hide_prices: true }]);
  await expect(withCatalogPriceVisibility("company", "template", output)).resolves.toEqual(hidden);
  expect(db.mock.calls[0][0]).toContain("company_id=eq.company&id=eq.template");
});

it("hides prices when the setting cannot be read", async () => {
  db.mockRejectedValue(new Error("column missing"));
  await expect(withCatalogPriceVisibility("company", "template", output)).resolves.toEqual(hidden);
});

it("keeps prices for a visible catalog, no catalog, or a company without the flag", async () => {
  db.mockResolvedValue([{ hide_prices: false }]);
  await expect(withCatalogPriceVisibility("company", "template", output)).resolves.toBe(output);
  db.mockClear();
  await expect(withCatalogPriceVisibility("company", undefined, output)).resolves.toBe(output);
  await expect(withCatalogPriceVisibility("other", "template", output)).resolves.toBe(output);
  expect(db).not.toHaveBeenCalled();
});
