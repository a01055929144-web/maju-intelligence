export function purchaseTaxEnabled(companyId: string) {
  return !!companyId && process.env.ERP_PURCHASE_TAX_ENABLED === "true"
    && companyId === process.env.FEATURE_PROFILE_REFERENCE_COMPANY_ID;
}
