export function ledgerPrintEnabled(companyId: string) {
  return !!companyId && process.env.ERP_LEDGER_PRINT_ENABLED === "true"
    && companyId === process.env.FEATURE_PROFILE_REFERENCE_COMPANY_ID;
}
