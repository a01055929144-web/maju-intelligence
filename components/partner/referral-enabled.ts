import { companyFeatures, isFeatureEnabled } from "@/lib/feature-flags";

// D1 등록 전에는 두 진입점 모두 비활성. 실제 접근 권한과 회사 범위는 API에서 다시 검사한다.
export function referralsEnabled(companyId: string) {
  const feature = companyFeatures.find((key: string) => key === "PARTNER_NETWORK");
  return Boolean(feature && isFeatureEnabled(feature, companyId));
}
