import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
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

  it("locks catalog writes before checking use and removing the column on down", () => {
    const sql = readFileSync(join(process.cwd(), "docs/sql-drafts/2026-12-13-S3-catalog-price-visibility.down.sql"), "utf8").toLowerCase();
    const lock = sql.indexOf("lock table public.margin_templates in access exclusive mode");
    const usageCheck = sql.indexOf("s3_catalog_price_visibility_in_use");
    const dropColumn = sql.indexOf("alter table public.margin_templates drop column hide_prices");
    expect(lock).toBeGreaterThan(-1);
    expect(usageCheck).toBeGreaterThan(lock);
    expect(dropColumn).toBeGreaterThan(usageCheck);
  });
});
