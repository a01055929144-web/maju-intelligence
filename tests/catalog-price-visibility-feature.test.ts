import { afterEach, describe, expect, it } from "vitest";
import { catalogPriceVisibilityEnabled } from "../lib/pricing/catalog-price-visibility-feature";

describe("S3 catalog price visibility flag", () => {
  afterEach(() => {
    delete process.env.CATALOG_PRICE_VISIBILITY_ENABLED;
    delete process.env.FEATURE_CATALOG_PRICE_VISIBILITY_COMPANY_IDS;
  });

  it("is off by default and requires both the switch and company allowlist", () => {
    expect(catalogPriceVisibilityEnabled("company-a")).toBe(false);
    process.env.CATALOG_PRICE_VISIBILITY_ENABLED = "true";
    expect(catalogPriceVisibilityEnabled("company-a")).toBe(false);
    process.env.FEATURE_CATALOG_PRICE_VISIBILITY_COMPANY_IDS = "company-a, company-b";
    expect(catalogPriceVisibilityEnabled("company-a")).toBe(true);
    expect(catalogPriceVisibilityEnabled("company-c")).toBe(false);
  });
});
