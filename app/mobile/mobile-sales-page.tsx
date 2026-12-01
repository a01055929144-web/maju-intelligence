import { redirect } from "next/navigation";
import { MobileSalesWorkspace } from "@/components/mobile-sales-workspace";
import { EmployeeMobileShell } from "@/components/ui/mobile";
import { getCustomerOperationalName, getCustomerSession } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { areHoldModulesEnabled, areStructuredFieldRecordsEnabled } from "@/lib/feature-modules";
import type { MobileNavKey } from "@/lib/mobile/nav-items";
import { isLegacyDeliveryOwner } from "@/domains/organization/staff-access";
import { isCiLayoutFixturesEnabled } from "@/lib/ci-layout-fixtures";
import { normalizeWorkspaceRole } from "@/lib/workspace";

export async function MobileSalesPage({ fixture = false, initialMode, page }: { fixture?: boolean; initialMode?: "new" | "sales" | "reminder"; page: Exclude<MobileNavKey, "today"> }) {
  const session = await getCustomerSession();
  if (!session) redirect("/mobile/join");
  if (!isFeatureEnabled("MOBILE_SHELL_V2", session.companyId) && !(fixture && isCiLayoutFixturesEnabled())) redirect("/mobile/sales");
  const deliveryOnly = isLegacyDeliveryOwner({ assignedVehicle: session.assignedVehicle, staffAccessV2Enabled: process.env.STAFF_ACCESS_V2_ENABLED === "true", workspaceRole: normalizeWorkspaceRole(session.workspaceRole) });
  if (deliveryOnly && page !== "map") redirect("/mobile/map?tab=stops");
  return <EmployeeMobileShell active={page} canAccessSales={!deliveryOnly} title={page === "map" ? "지도" : page === "leads" ? "리드" : "기록"}>
    <MobileSalesWorkspace actorName={getCustomerOperationalName(session)} canAccessSales={!deliveryOnly} companyName={session.companyName} fieldRecordsEnabled={isFeatureEnabled("FIELD_RECORDS", session.companyId)} holdModulesEnabled={areHoldModulesEnabled(session.companyId)} initialMode={initialMode} kakaoMapAppKey={process.env.NEXT_PUBLIC_KAKAO_MAP_APP_KEY} page={page} structuredRecordsEnabled={areStructuredFieldRecordsEnabled(session.companyId)} />
  </EmployeeMobileShell>;
}
