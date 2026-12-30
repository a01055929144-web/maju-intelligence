import { redirect } from "next/navigation";
import { MobileSalesWorkspace } from "@/components/mobile-sales-workspace";
import { EmployeeMobileShell } from "@/components/ui/mobile";
import { customerHasCapability, getAdminSession, getCustomerOperationalName, getCustomerSession } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { areHoldModulesEnabled, areStructuredFieldRecordsEnabled } from "@/lib/feature-modules";
import type { MobileNavKey } from "@/lib/mobile/nav-items";
import { isCiLayoutFixturesEnabled } from "@/lib/ci-layout-fixtures";
import { normalizeWorkspaceRole } from "@/lib/workspace";
import { mobilePageAllowed } from "@/domains/organization/menu-by-permission";
import { orderPushStaffScope } from "@/lib/order-push";

export async function MobileSalesPage({ fixture = false, initialMode, page }: { fixture?: boolean; initialMode?: "new" | "sales" | "reminder" | "route"; page: Exclude<MobileNavKey, "today"> }) {
  const session = await getCustomerSession();
  if (!session) redirect("/mobile/join");
  if (!isFeatureEnabled("MOBILE_SHELL_V2", session.companyId) && !(fixture && isCiLayoutFixturesEnabled())) redirect("/mobile/sales");
  // 12/26 대표: 배송기사도 영업을 한다 — 차량이 배정된 사람도 지도·리드·기록을 그대로 쓴다.
  // 권한 설정을 켠 사람은 권한 없는 화면을 주소로 열어도 막는다(켜기 전에는 그대로).
  const rolePermissions = session.rolePermissionGroup ? session.rolePermissions : undefined;
  if (!mobilePageAllowed(page, rolePermissions)) redirect(rolePermissions?.includes("delivery_app") ? "/mobile/today" : "/mobile/history");
  const canFixLocation = page === "leads" && Boolean(await getAdminSession());
  const showMergeHistory = page === "leads" && process.env.LEAD_MERGE_REVIEW_ENABLED === "true" && session.role === "owner" && customerHasCapability(session, "manage_customers");
  return <EmployeeMobileShell active={page} canAccessSales rolePermissions={rolePermissions} title={page === "map" ? "지도" : page === "leads" ? "리드" : "기록"}>
    <MobileSalesWorkspace showMergeHistory={showMergeHistory} canFixLocation={canFixLocation} actorName={getCustomerOperationalName(session)} canAccessSales companyName={session.companyName} fieldRecordsEnabled={isFeatureEnabled("FIELD_RECORDS", session.companyId)} holdModulesEnabled={areHoldModulesEnabled(session.companyId)} initialMode={initialMode} kakaoMapAppKey={process.env.NEXT_PUBLIC_KAKAO_MAP_APP_KEY} orderPushScope={orderPushStaffScope(session)} page={page} structuredRecordsEnabled={areStructuredFieldRecordsEnabled(session.companyId)} />
  </EmployeeMobileShell>;
}
