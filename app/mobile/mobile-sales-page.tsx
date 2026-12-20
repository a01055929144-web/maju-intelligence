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
import { mobilePageAllowed } from "@/domains/organization/menu-by-permission";
import { orderPushStaffScope } from "@/lib/order-push";

export async function MobileSalesPage({ fixture = false, initialMode, page }: { fixture?: boolean; initialMode?: "new" | "sales" | "reminder" | "route"; page: Exclude<MobileNavKey, "today"> }) {
  const session = await getCustomerSession();
  if (!session) redirect("/mobile/join");
  if (!isFeatureEnabled("MOBILE_SHELL_V2", session.companyId) && !(fixture && isCiLayoutFixturesEnabled())) redirect("/mobile/sales");
  const deliveryOnly = isLegacyDeliveryOwner({ assignedVehicle: session.assignedVehicle, staffAccessV2Enabled: process.env.STAFF_ACCESS_V2_ENABLED === "true", workspaceRole: normalizeWorkspaceRole(session.workspaceRole) });
  if (deliveryOnly && page !== "map") redirect("/mobile/map?tab=stops");
  // 권한 설정을 켠 사람은 권한 없는 화면을 주소로 열어도 막는다(켜기 전에는 그대로).
  const rolePermissions = session.rolePermissionGroup ? session.rolePermissions : undefined;
  if (!mobilePageAllowed(page, rolePermissions)) redirect(rolePermissions?.includes("delivery_app") ? "/mobile/today" : "/mobile/history");
  return <EmployeeMobileShell active={page} canAccessSales={!deliveryOnly} rolePermissions={rolePermissions} title={page === "map" ? "지도" : page === "leads" ? "리드" : "기록"}>
    <MobileSalesWorkspace actorName={getCustomerOperationalName(session)} canAccessSales={!deliveryOnly} companyName={session.companyName} fieldRecordsEnabled={isFeatureEnabled("FIELD_RECORDS", session.companyId)} holdModulesEnabled={areHoldModulesEnabled(session.companyId)} initialMode={initialMode} kakaoMapAppKey={process.env.NEXT_PUBLIC_KAKAO_MAP_APP_KEY} orderPushScope={orderPushStaffScope(session)} page={page} structuredRecordsEnabled={areStructuredFieldRecordsEnabled(session.companyId)} />
  </EmployeeMobileShell>;
}
