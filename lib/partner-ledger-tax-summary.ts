import { allRows } from "./all-rows";
import { supabaseRequest } from "./store";
import { summarizeTaxDocuments, taxMonthRange, type TaxDocument } from "@/domains/erp/tax-summary";

export function taxSummaryEnabled(companyId: string) {
  return !!companyId && process.env.ERP_TAX_SUMMARY_ENABLED === "true"
    && companyId === process.env.FEATURE_PROFILE_REFERENCE_COMPANY_ID;
}

export async function readTaxSummary(companyId: string, month: string) {
  const { from, to } = taxMonthRange(month);
  const documents = await allRows<TaxDocument>(path => supabaseRequest<TaxDocument[]>(path),
    "business_documents?select=id,customer_id,partner_name_snapshot,document_number,taxable_supply_amount,tax_amount,exempt_supply_amount,tax_invoice_locked_at"
    + `&company_id=eq.${encodeURIComponent(companyId)}&document_type=eq.sale&status=eq.confirmed`
    + `&document_date=gte.${from}&document_date=lte.${to}&order=document_date,id`);
  return summarizeTaxDocuments(documents);
}
