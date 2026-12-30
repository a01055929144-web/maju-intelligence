import { describe, expect, it } from "vitest";
import { pricingCatalogViewFrom, pricingCatalogViews } from "@/components/pricing-catalog-view";

describe("pricing catalog view", () => {
  it("defaults an invalid view to prices", () => {
    expect(pricingCatalogViewFrom("unknown", true)).toBe("prices");
    expect(pricingCatalogViewFrom(null, true)).toBe("prices");
  });

  it("exposes profit without enabling margin templates", () => {
    expect(pricingCatalogViews(false)).toEqual(["prices", "profit", "groups"]);
    expect(pricingCatalogViewFrom("profit", true)).toBe("profit");
    expect(pricingCatalogViewFrom("profit", false)).toBe("profit");
    expect(pricingCatalogViewFrom("catalogs", false)).toBe("prices");
    expect(pricingCatalogViewFrom("stores", false)).toBe("prices");
  });
});
