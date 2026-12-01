"use client";

import { Camera, ClipboardList, History, Map, Target } from "lucide-react";
import type { RolePermissionKey } from "@/domains/organization/role-settings";
import { mobileNavItems, type MobileNavKey } from "@/lib/mobile/nav-items";
import { BottomNav } from "./bottom-nav";
import { MobileShell } from "./mobile-shell";
import type { ReactNode } from "react";

const icons = { today: ClipboardList, map: Map, leads: Target, history: History };

export function EmployeeMobileShell({ active, canAccessSales, children, rolePermissions, title }: { active: MobileNavKey; canAccessSales: boolean; children: ReactNode; rolePermissions?: readonly RolePermissionKey[]; title: string }) {
  const items = mobileNavItems(canAccessSales, rolePermissions).map(item => {
    const Icon = icons[item.key];
    return { ...item, active: item.key === active, icon: <Icon className="h-5 w-5" /> };
  });
  return <MobileShell title={title} bottom={<BottomNav ariaLabel="직원 모바일 메뉴" center={{ href: "/mobile/field", icon: <Camera className="h-7 w-7" />, label: "현장 기록" }} items={items} />}><div className="pb-24">{children}</div></MobileShell>;
}
