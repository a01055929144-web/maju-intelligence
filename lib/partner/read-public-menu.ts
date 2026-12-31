import "server-only";
import { isPartnerRegion, partnerMenu, type PublicMembership } from "../../domains/partner/public-menu";
import { type CompanyFeature, isFeatureEnabled } from "../feature-flags";
import { supabaseRequest } from "../store";

export async function readPublicMenu(source: string, documentId: string, today: string, flag: CompanyFeature) {
  const { defaultSalesSheetId } = await import("../pricing/company-links");
  if (await defaultSalesSheetId(source) !== documentId) return null;
  return readRegionalMenu(source, today, flag);
}

export async function readRegionalMenu(source: string, today: string, flag: CompanyFeature, district?: string) {
  const filter = "partner_memberships?select=id,company_id,category,region,status,starts_on,ends_on,companies(name)" +
    `&status=eq.active&starts_on=lte.${today}&or=(ends_on.is.null,ends_on.gte.${today})`;
  const issuer = await supabaseRequest<PublicMembership[]>(filter + "&company_id=eq." + encodeURIComponent(source));
  const regions = Array.from(new Set(issuer.filter(row => row.company_id === source && row.category !== "ads" &&
    isPartnerRegion(row.region) && (!district || row.region === district)).map(row => row.region)));
  if (!regions.length) return null;
  const candidates = await supabaseRequest<PublicMembership[]>(
    filter + "&company_id=neq." + encodeURIComponent(source) +
    "&region=in.(" + [...regions, "*"].map(region => encodeURIComponent(region)).join(",") + ")"
  );
  return partnerMenu([...issuer, ...candidates.filter(row => isFeatureEnabled(flag, row.company_id))], source, today);
}
