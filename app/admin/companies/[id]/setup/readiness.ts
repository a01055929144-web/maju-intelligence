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
  return (await supabaseRequest<Array<{ id: string }>>(path)).length > 0;
}

async function hasStandardFeatureProfile(companyId: string) {
  const rows = await supabaseRequest<Array<{ groups: string[] | null; is_reference: boolean }>>(
    `company_feature_profiles?select=groups,is_reference&company_id=eq.${q(companyId)}&limit=1`,
  ).catch(() => []);
  const profile = rows[0];
  if (!profile) return false;
  return profile.is_reference || STANDARD_FEATURE_GROUPS.every((group) => profile.groups?.includes(group));
}

async function hasLeadInSalesArea(companyId: string) {
  const regions = await getCompanyLeadSearchRegions(companyId, "assigned");
  const counts = await Promise.all(
    regions.map((region) => countCompanyLeadsInAdministrativeArea(companyId, region.label)),
  );
  return counts.some((count) => count > 0);
}

async function hasPublishedPriceSheet(companyId: string) {
  const documents = await supabaseRequest<Array<{ id: string }>>(
    `pricing_documents?select=id&company_id=eq.${q(companyId)}&kind=eq.sheet&archived_at=is.null&limit=100`,
  );
  if (!documents.length) return false;
  return hasRows(
    `pricing_document_versions?select=id&company_id=eq.${q(companyId)}&document_id=in.(${documents.map((document) => q(document.id)).join(",")})&published_at=not.is.null&limit=1`,
  );
}

export async function readCompanySetupReadiness(companyId: string): Promise<CompanySetupReadiness> {
  const company = q(companyId);
  const now = q(new Date().toISOString());
  const [standardFeatureProfile, leadInSalesArea, product, publishedPriceSheet, salesQr, customer, firstOrder] = await Promise.all([
    hasStandardFeatureProfile(companyId),
    hasLeadInSalesArea(companyId),
    hasRows(`product_catalog?select=id&company_id=eq.${company}&is_active=eq.true&limit=1`),
    hasPublishedPriceSheet(companyId),
    hasRows(`pricing_document_share_links?select=id&company_id=eq.${company}&lead_id=is.null&send_id=is.null&revoked_at=is.null&expires_at=gt.${now}&limit=1`),
    hasRows(`normalized_customers?select=id&company_id=eq.${company}&duplicate_of=is.null&limit=1`),
    hasRows(`store_orders?select=id&company_id=eq.${company}&limit=1`),
  ]);
  return { customer, firstOrder, leadInSalesArea, product, publishedPriceSheet, salesQr, standardFeatureProfile };
}
