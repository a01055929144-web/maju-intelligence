import "server-only";

import {
  countCompanyLeadsInAdministrativeArea,
  getCompanyLeadSearchRegions,
  supabaseRequest,
} from "@/lib/store";

export type CompanySetupReadiness = {
  readonly deliverySetup: "ready" | "no-territory" | "no-days" | "no-settings" | "unknown";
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

async function deliverySetup(companyId: string): Promise<CompanySetupReadiness["deliverySetup"]> {
  const company = q(companyId);
  try {
    const scope = `company_id=eq.${company}&is_active=eq.true&limit=1`;
    const territories = await supabaseRequest<{ id: string }[]>(`delivery_territories?select=id&${scope}`);
    if (!territories.length) return "no-territory";
    const rules = await supabaseRequest<{ delivery_weekdays: number[] }[]>(
      `store_order_territory_rules?select=delivery_weekdays,delivery_territories!inner(id)&company_id=eq.${company}&delivery_territories.company_id=eq.${company}&delivery_territories.is_active=eq.true&delivery_weekdays=neq.{}&limit=1`,
    );
    const days = rules[0]?.delivery_weekdays;
    if (!days?.length || days.length > 7 || days.some(day => !Number.isInteger(day) || day < 0 || day > 6)) return "no-days";
    const settings = await supabaseRequest<{ company_id: string }[]>(`store_order_settings?select=company_id&company_id=eq.${company}&limit=1`);
    return settings[0]?.company_id === companyId ? "ready" : "no-settings";
  } catch {
    return "unknown";
  }
}

export async function readCompanySetupReadiness(companyId: string): Promise<CompanySetupReadiness> {
  const company = q(companyId);
  const [standardFeatureProfile, leadInSalesArea, product, publishedPriceSheet, salesQr, customer, firstOrder, delivery] = await Promise.all([
    hasStandardFeatureProfile(companyId),
    hasLeadInSalesArea(companyId),
    hasRows(`product_catalog?select=id&company_id=eq.${company}&is_active=eq.true&limit=1`),
    hasPublishedPriceSheet(companyId),
    hasRows(`companies?select=id&id=eq.${company}&sales_link_slug=not.is.null&limit=1`),
    hasRows(`normalized_customers?select=id&company_id=eq.${company}&duplicate_of=is.null&limit=1`),
    hasRows(`store_orders?select=id&company_id=eq.${company}&limit=1`),
    deliverySetup(companyId),
  ]);
  return { customer, firstOrder, leadInSalesArea, product, publishedPriceSheet, salesQr, standardFeatureProfile, deliverySetup: delivery };
}
