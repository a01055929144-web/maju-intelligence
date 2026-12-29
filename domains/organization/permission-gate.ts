import type { RoleGroupKey, RolePermissionKey } from "./role-settings";

// 권한별 화면(대표 12/2): 권한 설정(ROLE_PERMISSIONS_ENABLED)이 켜져 있고 이 사람에게 권한 묶음이 있으면 그 묶음이 기준이다.
// 꺼져 있거나 묶음이 없으면 지금까지의 규칙(legacyAllowed)을 그대로 쓴다 — 켜기 전에는 동작이 바뀌지 않는다.
export type PermissionSubject = { rolePermissionGroup?: RoleGroupKey | null; rolePermissions?: readonly RolePermissionKey[] } | null | undefined;

export function permissionGoverns(subject: PermissionSubject, enabled: boolean) {
  return enabled && Boolean(subject?.rolePermissionGroup);
}

export function gateByPermission(subject: PermissionSubject, needed: RolePermissionKey, legacyAllowed: boolean, enabled: boolean) {
  if (!permissionGoverns(subject, enabled)) return legacyAllowed;
  return (subject?.rolePermissions ?? []).includes(needed);
}

/** 메뉴·화면 한 칸에 필요한 권한(하나라도 있으면 보임). 권한 설정이 꺼져 있으면(subject 없음) 전부 보인다. */
export function isMenuAllowed(required: RolePermissionKey | readonly RolePermissionKey[] | undefined, permissions: readonly RolePermissionKey[] | undefined) {
  if (!permissions || required === undefined) return true;
  const list = typeof required === "string" ? [required] : required;
  return list.some((key) => permissions.includes(key));
}
