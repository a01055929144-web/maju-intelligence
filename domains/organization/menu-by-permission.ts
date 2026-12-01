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
