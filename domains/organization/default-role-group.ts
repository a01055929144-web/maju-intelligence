import type { RoleGroupKey, RolePermissionKey } from "./role-settings";

// 권한 묶음이 아직 없는 직원의 기본값(대표 12/2): 알바를 뺀 직원·관리자는 기본 전부 쓰고, 대표가 사람마다 꺼서 줄인다.
// - 대표 → 대표, 관리자 → 관리자(직원·권한 변경 포함)
// - 일반 직원("전체") → 관리자와 같은 권한에서 "직원·권한 변경"만 끔
// - 알바(temporary) → 배송 화면만(주문·금액·거래처 연락처·영업은 끔, 대표가 영업 등으로 바꿀 수 있음)
// DB 에 값을 채우지 않고 읽을 때 계산하므로, 권한 설정을 켜기 전에 기존 직원을 따로 채울 필요가 없다.
export type DefaultRoleGroup = { groupKey: RoleGroupKey; overrides: Partial<Record<RolePermissionKey, boolean>> };

export function defaultRoleGroupFor(member: { role?: string | null; permissionRole?: string | null }): DefaultRoleGroup {
  if (member.permissionRole === "temporary") return { groupKey: "delivery", overrides: { customer_contacts: false, orders_fulfillment: false, sales_leads_map: false } };
  if (member.role === "owner" || member.permissionRole === "owner") return { groupKey: "owner", overrides: {} };
  if (member.role === "manager" || member.permissionRole === "manager") return { groupKey: "manager", overrides: {} };
  return { groupKey: "manager", overrides: { manage_staff_permissions: false } };
}
