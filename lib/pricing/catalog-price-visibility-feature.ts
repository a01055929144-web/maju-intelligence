export function catalogPriceVisibilityEnabled(companyId: string) {
  return process.env.CATALOG_PRICE_VISIBILITY_ENABLED === "true" &&
    (process.env.FEATURE_CATALOG_PRICE_VISIBILITY_COMPANY_IDS || "").split(",").some(id => id.trim() === companyId);
}
