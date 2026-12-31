import "server-only";
import { partnerMenu, type PublicMembership } from "../../domains/partner/public-menu";
import { companyFeatures, isFeatureEnabled } from "../feature-flags";
import { supabaseRequest } from "../store";

export async function publicPartnerMenu(source: string, documentId: string, today: string) {
  try {
    const flag = companyFeatures.find((key: string) => key === "PARTNER_NETWORK");
    if (!flag || !isFeatureEnabled(flag, source) || !isFeatureEnabled("COMPANY_SALES_LINK", source) ||
      !isFeatureEnabled("COMPANY_LINK_UNIFY", source)) return null;
    const { defaultSalesSheetId } = await import("../pricing/company-links");
    if (await defaultSalesSheetId(source) !== documentId) return null;
    const filter = "partner_memberships?select=company_id,category,region,status,starts_on,ends_on" +
      `&status=eq.active&starts_on=lte.${today}&or=(ends_on.is.null,ends_on.gte.${today})`;
    const issuer = await supabaseRequest<PublicMembership[]>(filter + "&company_id=eq." + encodeURIComponent(source));
    const regions = Array.from(new Set(issuer.filter(row => row.company_id === source && row.category !== "ads" &&
      /^[가-힣]+[시군구]$/.test(row.region)).map(row => row.region)));
    if (!regions.length) return null;
    const candidates = await supabaseRequest<PublicMembership[]>(
      filter + "&company_id=neq." + encodeURIComponent(source) +
      "&region=in.(" + [...regions, "*"].map(region => encodeURIComponent(region)).join(",") + ")"
    );
    return partnerMenu([...issuer, ...candidates.filter(row => isFeatureEnabled(flag, row.company_id))], source, today);
  } catch {
    // 참여 표가 아직 없거나 조회 실패 시 원래 단가표만 제공한다.
    return null;
  }
}
