import { companyFeatures, isFeatureEnabled } from "../feature-flags";

export async function publicPartnerMenu(source: string, documentId: string, today: string) {
  try {
    const flag = companyFeatures.find((key: string) => key === "PARTNER_NETWORK");
    if (!flag || !isFeatureEnabled(flag, source) || !isFeatureEnabled("COMPANY_SALES_LINK", source) ||
      !isFeatureEnabled("COMPANY_LINK_UNIFY", source)) return null;
    const { readPublicMenu } = await import("./read-public-menu");
    return await readPublicMenu(source, documentId, today, flag);
  } catch {
    // 참여 표가 아직 없거나 조회 실패 시 원래 단가표만 제공한다.
    return null;
  }
}
