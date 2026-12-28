import "server-only";

import {
  countCompanyLeadsInAdministrativeArea,
  getCompanyLeadSearchRegions,
  supabaseRequest,
} from "@/lib/store";

export type CompanySetupReadiness = {
  readonly customer: boolean;
  readonly firstOrder: boolean;
  readonly leadInSalesArea: boolean;
  readonly product: boolean;
  readonly publishedPriceSheet: boolean;
  readonly salesQr: boolean;
  readonly standardFeatureProfile: boolean;
};

const STANDARD_FEATURE_GROUPS = ["sales", "pricing", "store", "delivery", "admin"] as const;
const q = encodeURIComponent;

async function hasRows(path: string) {
  return (await supabaseRequest<Array<{ id: string }>>(path).catch(() => [])).length > 0;
}

async function hasStandardFeatureProfile(companyId: string) {
  const [profiles, referenceRows] = await Promise.all([
    supabaseRequest<Array<{ groups: string[] | null; is_reference: boolean }>>(
      `company_feature_profiles?select=groups,is_reference&company_id=eq.${q(companyId)}&limit=1`,
    ).catch(() => []),
    supabaseRequest<Array<{ company_id: string }>>(
      "company_feature_profiles?select=company_id&is_reference=eq.true&limit=1",
    ).catch(() => []),
  ]);
  const profile = profiles[0];
  if (!profile) return false;
  if (profile.is_reference) return true;
  return referenceRows.length > 0 && STANDARD_FEATURE_GROUPS.every((group) => profile.groups?.includes(group));
}

async function hasLeadInSalesArea(companyId: string) {
  const regions = await getCompanyLeadSearchRegions(companyId, "assigned");
  const counts = await Promise.all(
    regions.map((region) => countCompanyLeadsInAdministrativeArea(companyId, region.label)),
  );
  return counts.some((count) => count > 0);
}

async function hasPublishedPriceSheet(companyId: string) {
  return hasRows(
    `pricing_document_versions?select=id,pricing_documents!inner(id)&company_id=eq.${q(companyId)}&published_at=not.is.null&pricing_documents.kind=eq.sheet&pricing_documents.archived_at=is.null&limit=1`,
  );
}

export async function readCompanySetupReadiness(companyId: string): Promise<CompanySetupReadiness> {
  const company = q(companyId);
  const [standardFeatureProfile, leadInSalesArea, product, publishedPriceSheet, salesQr, customer, firstOrder] = await Promise.all([
    hasStandardFeatureProfile(companyId),
    hasLeadInSalesArea(companyId),
    hasRows(`product_catalog?select=id&company_id=eq.${company}&is_active=eq.true&limit=1`),
    hasPublishedPriceSheet(companyId),
    hasRows(`companies?select=id&id=eq.${company}&sales_link_slug=not.is.null&limit=1`),
    hasRows(`normalized_customers?select=id&company_id=eq.${company}&duplicate_of=is.null&limit=1`),
    hasRows(`store_orders?select=id&company_id=eq.${company}&limit=1`),
  ]);
  return { customer, firstOrder, leadInSalesArea, product, publishedPriceSheet, salesQr, standardFeatureProfile };
}
