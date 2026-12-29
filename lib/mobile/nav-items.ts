import { mobileNavKeysByPermission } from "../../domains/organization/menu-by-permission";
import type { RolePermissionKey } from "../../domains/organization/role-settings";

export type MobileNavKey = "today" | "map" | "leads" | "history";

/** permissions 가 있으면(권한 설정 켠 사람) 권한 있는 칸만, 없으면 지금 4칸 그대로. */
export function mobileNavItems(canAccessSales: boolean, permissions?: readonly RolePermissionKey[]) {
  const allowed = new Set(mobileNavKeysByPermission(permissions));
  const sales = permissions ? permissions.includes("sales_leads_map") : canAccessSales;
  return [
    { href: "/mobile/today", key: "today" as const, label: "오늘" },
    { href: "/mobile/map", key: "map" as const, label: "지도" },
    sales
      ? { href: "/mobile/leads", key: "leads" as const, label: "리드" }
      : { href: "/mobile/map?tab=stops", key: "leads" as const, label: "정류장" },
    { href: "/mobile/history", key: "history" as const, label: "기록" },
  ].filter((item) => allowed.has(item.key));
}
