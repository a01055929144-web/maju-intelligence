// 12/15 D-M5 대표 결정: 기사 화면과 영업 화면의 아래 메뉴를 하나로. 화면을 오가도 메뉴가 바뀌지 않게 같은 칸·같은 순서.
// (MOBILE_SHELL_V2 화면은 mobileNavItems를 그대로 쓴다.)
export type StaffNavKey = "today" | "sales" | "map" | "history";

export type StaffNavItem = { readonly href: string; readonly key: StaffNavKey; readonly label: string };

export function staffNavItems(sales: boolean): StaffNavItem[] {
  return [
    { href: "/mobile/today", key: "today", label: "오늘 코스" },
    ...(sales ? [{ href: "/mobile/sales", key: "sales" as const, label: "영업" }, { href: "/mobile/sales#lead-map", key: "map" as const, label: "영업 지도" }] : []),
    { href: "/mobile/today#delivery-history", key: "history", label: "배송 기록" }
  ];
}
