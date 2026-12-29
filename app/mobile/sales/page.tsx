import { redirect } from "next/navigation";
import { MobileSalesWorkspace } from "@/components/mobile-sales-workspace";
import { getCustomerOperationalName, getCustomerSession } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { areHoldModulesEnabled, areStructuredFieldRecordsEnabled } from "@/lib/feature-modules";
import { MobileLegacyHashRedirect } from "@/components/mobile-legacy-hash-redirect";
import { orderPushStaffScope } from "@/lib/order-push";

export default async function MobileSalesPage({ searchParams }: { searchParams?: Promise<{ mode?: string }> }) {
  const session = await getCustomerSession();
  if (!session) redirect("/mobile/join");
  const mobileShellV2 = isFeatureEnabled("MOBILE_SHELL_V2", session.companyId);
  const requestedMode = (await searchParams)?.mode;
  const mode = requestedMode === "new" || requestedMode === "route" ? requestedMode : "sales";

  return <><MobileLegacyHashRedirect defaultTarget="/mobile/map" enabled={mobileShellV2} /><MobileSalesWorkspace actorName={getCustomerOperationalName(session)} companyId={session.companyId} userId={session.userId} companyName={session.companyName} fieldRecordsEnabled={isFeatureEnabled("FIELD_RECORDS", session.companyId)} holdModulesEnabled={areHoldModulesEnabled(session.companyId)} initialMode={mode} kakaoMapAppKey={process.env.NEXT_PUBLIC_KAKAO_MAP_APP_KEY} orderPushScope={orderPushStaffScope(session)} structuredRecordsEnabled={areStructuredFieldRecordsEnabled(session.companyId)} recontactRulesEnabled={isFeatureEnabled("COMPANY_RECONTACT_RULES", session.companyId)} photoRequired={isFeatureEnabled("MOBILE_SALES_PHOTO_REQUIRED", session.companyId)} /></>;
}
