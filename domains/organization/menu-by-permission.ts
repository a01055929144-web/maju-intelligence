import type { RolePermissionKey } from "./role-settings";

// 모바일 하단 메뉴: 권한 있는 것만, 우선순위(배송 → 영업 → 주문 → 금액)로. 4칸을 넘으면 앞 3칸 + "더보기"에 나머지.
// 권한 없는 메뉴는 아예 보이지 않는다.
export type MobileMenuKey = "delivery" | "sales" | "orders" | "money" | "more";

const PRIORITY: ReadonlyArray<{ key: Exclude<MobileMenuKey, "more">; permission: RolePermissionKey }> = [
  { key: "delivery", permission: "delivery_app" },
  { key: "sales", permission: "sales_leads_map" },
  { key: "orders", permission: "orders_fulfillment" },
  { key: "money", permission: "vouchers_money" },
];
const MAX_TABS = 4;

export function mobileMenuByPermission(permissions: ReadonlyArray<RolePermissionKey>): { tabs: MobileMenuKey[]; more: MobileMenuKey[] } {
  const allowed = PRIORITY.filter((item) => permissions.includes(item.permission)).map((item) => item.key);
  if (allowed.length <= MAX_TABS) return { tabs: allowed, more: [] };
  return { tabs: [...allowed.slice(0, MAX_TABS - 1), "more"], more: allowed.slice(MAX_TABS - 1) };
}

// 직원 모바일 하단 메뉴(오늘·지도·리드/정류장·기록) 칸을 권한으로 정한다. 권한 설정이 꺼져 있으면(permissions 없음) 지금 4칸 그대로.
export type MobileNavKey = "today" | "map" | "leads" | "history";

export function mobileNavKeysByPermission(permissions: ReadonlyArray<RolePermissionKey> | undefined): MobileNavKey[] {
  if (!permissions) return ["today", "map", "leads", "history"];
  const delivery = permissions.includes("delivery_app");
  const sales = permissions.includes("sales_leads_map");
  const keys: MobileNavKey[] = [];
  if (delivery) keys.push("today");
  if (delivery || sales) keys.push("map", "leads"); // 영업 권한이 없으면 "리드" 자리는 화면에서 "정류장"으로 보인다
  keys.push("history");
  return keys;
}

/** 직접 주소로 들어와도 권한 없는 모바일 화면은 열지 않는다(권한 설정이 꺼져 있으면 항상 허용). */
export function mobilePageAllowed(page: MobileNavKey, permissions: ReadonlyArray<RolePermissionKey> | undefined) {
  if (!permissions) return true;
  if (page === "leads") return permissions.includes("sales_leads_map");
  return mobileNavKeysByPermission(permissions).includes(page);
}
