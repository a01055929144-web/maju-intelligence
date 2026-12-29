// 11/3: 사무(내근: 주문 접수·정산·전화 응대)와 기타 추가. DB 제약 변경 승인 필요(docs/db-approval/20261103_staff_duties_office.sql).
export const STAFF_DUTIES = ["sales", "delivery", "office", "other"] as const;
export type StaffDuty = (typeof STAFF_DUTIES)[number];

export const STAFF_PERMISSION_ROLES = ["owner", "manager", "staff", "temporary"] as const;
export type StaffPermissionRole = (typeof STAFF_PERMISSION_ROLES)[number];

export const STAFF_DUTY_LABELS: Record<StaffDuty, string> = {
  sales: "영업",
  delivery: "배송",
  office: "사무",
  other: "기타"
};

export const STAFF_PERMISSION_LABELS: Record<StaffPermissionRole, string> = {
  owner: "대표",
  manager: "관리자",
  staff: "직원",
  temporary: "임시 직원"
};

export function normalizeStaffDuties(value: unknown): StaffDuty[] {
  if (!Array.isArray(value)) return [];
  return STAFF_DUTIES.filter((duty) => value.includes(duty));
}

export function normalizeStaffPermissionRole(value: unknown): StaffPermissionRole {
  if (value === "owner" || value === "manager" || value === "temporary") return value;
  return "staff";
}

export function legacyRoleToStaffAccess(role?: string | null): {
  duties: StaffDuty[];
  permissionRole: StaffPermissionRole;
} {
  if (role === "owner") return { duties: ["sales", "delivery"], permissionRole: "owner" };
  if (role === "manager") return { duties: ["sales", "delivery"], permissionRole: "manager" };
  // 12/26 대표: 배송기사도 영업을 한다(오늘 배송이 있으면 [오늘]로, 없으면 영업 화면으로 연다).
  if (role === "driver") return { duties: ["sales", "delivery"], permissionRole: "staff" };
  if (role === "sales") return { duties: ["sales"], permissionRole: "staff" };
  return { duties: [], permissionRole: "staff" };
}

export function getDefaultTemporaryExpiry(now = new Date()) {
  const expiresAt = new Date(now);
  expiresAt.setUTCDate(expiresAt.getUTCDate() + 30);
  return expiresAt.toISOString().slice(0, 10);
}

export function getTemporaryExpiryDays(expiresOn: string | null, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiresOn || "") || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return null;
  const days = Math.round((Date.parse(`${expiresOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  return days >= 0 && days <= 3 ? days : null;
}

export function validateStaffAccess(input: {
  duties: StaffDuty[];
  permissionRole: StaffPermissionRole;
  expiresOn?: string | null;
}) {
  if (!input.duties.length) return "담당 업무를 하나 이상 선택해주세요.";
  if (input.permissionRole === "temporary" && !input.expiresOn) return "임시 직원은 만료일이 필요합니다.";
  return null;
}

export function resolveMobileStaffLanding(input: { duties: StaffDuty[]; hasTodayRoute: boolean }) {
  if (input.duties.length === 1) return input.duties[0] === "delivery" ? "/mobile/today" : "/mobile/sales";
  if (input.duties.includes("delivery") && input.hasTodayRoute) return "/mobile/today";
  return "/mobile/sales";
}

/** Preserve a delivery assignee's legacy mobile workflow while staff access v2 is off. */
export function isLegacyDeliveryOwner(input: {
  assignedVehicle?: string | null;
  staffAccessV2Enabled: boolean;
  workspaceRole?: string | null;
}) {
  return !input.staffAccessV2Enabled && input.workspaceRole === "owner" && Boolean(input.assignedVehicle?.trim());
}

export function canGrantStaffPermission(actor: "maju_admin" | StaffPermissionRole, nextRole: StaffPermissionRole) {
  if (nextRole !== "owner") return actor === "maju_admin" || actor === "owner" || actor === "manager";
  return actor === "maju_admin" || actor === "owner";
}

export function canChangeStaffPermission(
  actor: "maju_admin" | StaffPermissionRole,
  currentRole: StaffPermissionRole,
  nextRole: StaffPermissionRole
) {
  if (currentRole === "owner" && actor !== "owner" && actor !== "maju_admin") return false;
  return canGrantStaffPermission(actor, nextRole);
}
