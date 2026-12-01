export type MobileNavKey = "today" | "map" | "leads" | "history";

export function mobileNavItems(canAccessSales: boolean) {
  return [
    { href: "/mobile/today", key: "today" as const, label: "오늘" },
    { href: "/mobile/map", key: "map" as const, label: "지도" },
    canAccessSales
      ? { href: "/mobile/leads", key: "leads" as const, label: "리드" }
      : { href: "/mobile/map?tab=stops", key: "leads" as const, label: "정류장" },
    { href: "/mobile/history", key: "history" as const, label: "기록" },
  ];
}
