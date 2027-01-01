"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Building2, CreditCard, FileSpreadsheet, Gift, Handshake, Home, MapPinned, MapPinOff, Palette, ServerCog, ShieldCheck, Store, Users } from "lucide-react";
import { AppSidebar, type AppSidebarGroup } from "@/components/app-sidebar";
import type { AdminSession } from "@/lib/auth";
import { AdminLogoutButton } from "@/app/admin/logout-button";
import { resolveDisplayName } from "@/lib/display-name";

// 12/31 관리자 리뉴얼 1단계(docs/design/2026-12-31-admin-renewal.md): 매장 · 고객사 · 마주 · 설정 4묶음.
const adminNavigation: AppSidebarGroup[] = [
  { label: "홈", items: [{ active: "overview", href: "/admin", icon: Home, label: "관리자 홈" }] },
  {
    label: "매장",
    items: [
      { active: "stores", href: "/admin/stores", icon: Store, label: "매장 관리" },
      { active: "owners", href: "/admin/owners", icon: Users, label: "점주 관리" }
    ]
  },
  {
    label: "고객사",
    items: [
      { active: "companies", href: "/admin/companies", icon: Building2, label: "유통사 관리" },
      { active: "partners", href: "/admin/partners", icon: Handshake, label: "제휴업체" },
      { active: "storeAds", href: "/admin/store-ads", icon: Gift, label: "제휴 혜택" }
    ]
  },
  {
    label: "마주",
    items: [
      { active: "map", href: "/admin/sales", icon: MapPinned, label: "영업" },
      { active: "regions", href: "/admin/regions", icon: Building2, label: "영업지역" },
      { active: "inquiries", href: "/admin/inquiries", icon: Handshake, label: "상담문의" }
    ]
  },
  {
    label: "설정",
    items: [
      { active: "accounts", href: "/admin/accounts", icon: ShieldCheck, label: "계정 관리" },
      { active: "billing", href: "/admin/billing", icon: CreditCard, label: "결제 관리" },
      { active: "uploads", href: "/admin/uploads", icon: FileSpreadsheet, label: "가져오기 이력" },
      { active: "unlocated", href: "/admin/operations/unlocated-leads", icon: MapPinOff, label: "위치 못 찾은 리드" },
      { active: "system", href: "/admin/system", icon: ServerCog, label: "시스템 점검" },
      { active: "design", href: "/admin/design", icon: Palette, label: "디자인 규칙" }
    ]
  }
];

const superAdminOnly = new Set(["storeAds", "partners", "inquiries"]);

export function AdminAppShell({ adminMapEnabled, adminStoresEnabled, children, session }: { readonly adminMapEnabled: boolean; readonly adminStoresEnabled: boolean; readonly children: ReactNode; readonly session: AdminSession }) {
  const pathname = usePathname();
  if (pathname === "/admin/login") return children;
  const superAdmin = session.role === "super_admin" && Boolean(session.userId);
  const navigation = adminNavigation.map((group) => ({ ...group, items: group.items.filter((item) =>
    (!superAdminOnly.has(item.active) || superAdmin) &&
    (adminMapEnabled || item.active !== "map") && (adminStoresEnabled || (item.active !== "stores" && item.active !== "owners"))) }))
    .filter((group) => group.items.length > 0);
  const displayName = resolveDisplayName({ loginId: session.loginId, name: session.name });

  return (
    <div className="maju-app-bg flex min-h-screen flex-col lg:flex-row">
      <AppSidebar brand="MAJU 관리자" context={displayName} groups={navigation} homeHref="/admin" storageScope={session.userId || session.email} renderFooter={(collapsed) => <div className={collapsed ? "flex justify-center" : "flex items-center justify-between gap-2"}>{!collapsed ? <div className="min-w-0"><p className="truncate text-sm font-bold text-white">{displayName}</p><p className="truncate text-xs font-semibold text-white/60">{session.role}</p></div> : null}<AdminLogoutButton compact={collapsed} sidebar /></div>} variant="admin" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
