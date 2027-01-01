"use client";

import type { RolePermissionKey } from "@/domains/organization/role-settings";
import Link from "next/link";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { Bell, Building2, ClipboardList, Home, LogOut, Menu, Route, Settings, Smartphone, X } from "lucide-react";
import { useOrderNotifications } from "@/hooks/use-order-notifications";
import { useInquiryCount } from "@/hooks/use-inquiry-count";
import { AppSidebar } from "@/components/app-sidebar";
import { InfoTooltip } from "@/components/info-tooltip";
import { CustomerWorkspaceKey, getCustomerNavigationGroups, getCustomerWorkspaceLabel } from "@/lib/customer-navigation";
import { normalizeWorkspaceRole, workspaceRoleLabels } from "@/lib/workspace";
import { resolveDisplayName } from "@/lib/display-name";
import { clearCurrentOrderPushSubscription } from "@/lib/order-push-client";
import { StaffOrderPushNotice } from "@/components/staff-order-alerts";

type CustomerAppShellProps = {
  readonly initialSidebar?: Pick<ShellMe, "features" | "rolePermissions" | "role"> | null;
  readonly active: CustomerWorkspaceKey;
  readonly children: ReactNode;
  readonly companyName: string;
  readonly fullBleed?: boolean;
  readonly hidePageTitle?: boolean;
  /** 휴대폰 검은 머리줄에 화면 제목을 넣지 않을 때(홈 대시보드처럼 화면이 직접 제목·탭을 그리는 곳). */
  readonly hideMobileTitle?: boolean;
  /** 제목 오른쪽(같은 줄)에 놓는 탭. 있으면 본문 위에 따로 탭 줄을 만들지 않는다. */
  readonly headerNav?: ReactNode;
  readonly mode?: "admin-preview" | "customer";
  readonly previewCompanyId?: string;
  readonly showHoldModules?: boolean;
  readonly rightAction?: ReactNode;
  readonly title: string;
  readonly subtitle?: string;
  readonly userName?: string;
  readonly workspaceRole?: string;
};

// 11/3: 페이지 이동마다 메뉴(주문·단가 묶음)가 사라졌다 다시 나타나던 깜빡임 방지 — 마지막 응답을 탭 메모리에 둡니다.
type ShellMe = { rolePermissions?: RolePermissionKey[]; companyName?: string; displayName?: string; features: { companyMobileV1?: boolean; pricing: boolean; storeOrdering: boolean; orderLiveUpdates?: boolean; orderFulfillment?: boolean; orderPushStaff?: boolean; partnerReferrals?: boolean; storeInquiries?: boolean }; role?: string; scope: string };
let shellMeMemory: ShellMe | null = null;

export function CustomerAppShell({ initialSidebar, active, children, companyName, fullBleed = false, headerNav, hideMobileTitle = false, hidePageTitle = false, mode = "customer", previewCompanyId, rightAction, showHoldModules = false, subtitle, title, userName, workspaceRole }: CustomerAppShellProps) {
  const cached = mode === "customer" && !initialSidebar ? shellMeMemory : null;
  const [mobileAlertsOpen, setMobileAlertsOpen] = useState(false);
  const [resolvedWorkspaceRole, setResolvedWorkspaceRole] = useState(initialSidebar?.role || workspaceRole || cached?.role);
  const [features, setFeatures] = useState(initialSidebar?.features || cached?.features || { pricing: false, storeOrdering: false });
  const [sidebarScope, setSidebarScope] = useState(cached?.scope || "");
  const [rolePermissions, setRolePermissions] = useState<RolePermissionKey[] | undefined>(initialSidebar ? initialSidebar.rolePermissions : cached?.rolePermissions);
  const [liveCompanyName, setLiveCompanyName] = useState(cached?.companyName || companyName);
  const [liveUserName, setLiveUserName] = useState(cached?.displayName || resolveDisplayName({ name: userName }));
  const normalizedRole = normalizeWorkspaceRole(resolvedWorkspaceRole);
  const roleLabel = workspaceRoleLabels[normalizedRole];
  const compactMapHome = fullBleed && hidePageTitle;
  const canViewOrderNotifications = mode === "customer" && features.pricing && features.storeOrdering
    && (features.orderPushStaff && rolePermissions ? rolePermissions.includes("orders_fulfillment") : ["owner", "manager", "sales"].includes(normalizedRole));
  const staffPushScope = mode === "customer" && features.orderPushStaff ? sidebarScope : "";
  const notificationScope = canViewOrderNotifications || staffPushScope ? sidebarScope : "";
  const alerts = useOrderNotifications(notificationScope, canViewOrderNotifications && features.orderLiveUpdates === true, title,
    { syncBadge: Boolean(staffPushScope), badgeOnly: Boolean(staffPushScope) && !canViewOrderNotifications });
  const newOrderCount = alerts.count;
  const newInquiryCount = useInquiryCount(mode === "customer", sidebarScope);
  const customerMobileEnabled = mode === "customer" && features.companyMobileV1 === true;

  useEffect(() => {
    if (mode !== "customer") return;
    let mounted = true;
    fetch("/api/customer/me", { cache: "no-store", headers: { "x-maju-shell": "1" } })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (!mounted || !payload) return;
        const next: ShellMe = {
          companyName: payload.companyName || undefined,
          displayName: resolveDisplayName({ loginId: payload.session?.loginId, name: payload.session?.name }),
          features: { companyMobileV1: payload.features?.companyMobileV1 === true, pricing: payload.features?.pricing === true, storeOrdering: payload.features?.storeOrdering === true, orderLiveUpdates: payload.features?.orderLiveUpdates === true, orderFulfillment: payload.features?.orderFulfillment === true, orderPushStaff: payload.features?.orderPushStaff === true, partnerReferrals: payload.features?.partnerReferrals === true, storeInquiries: payload.features?.storeInquiries === true },
          rolePermissions: payload.session?.rolePermissionGroup && Array.isArray(payload.session?.rolePermissions) ? payload.session.rolePermissions : undefined,
          role: payload.session?.workspaceRole,
          scope: payload.session?.companyId && (payload.session.userId || payload.session.email) ? `${payload.session.companyId}:${payload.session.userId || payload.session.email}` : ""
        };
        shellMeMemory = next;
        if (next.role) setResolvedWorkspaceRole(next.role);
        if (next.scope) setSidebarScope(next.scope);
        setRolePermissions(next.rolePermissions);
        if (next.companyName) setLiveCompanyName(next.companyName);
        if (next.displayName) setLiveUserName(next.displayName);
        setFeatures(next.features);
      })
      .catch(() => null);
    // 회사명은 DB 최신값을 쓰되, 이 느린 조회가 메뉴 기능·권한을 막지는 않는다.
    fetch("/api/customer/me", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => { if (mounted && payload?.companyName) setLiveCompanyName(payload.companyName); })
      .catch(() => null);
    return () => { mounted = false; };
  }, [mode]);

  return (
    <main className={`maju-app-bg min-h-screen text-slate-950 ${fullBleed ? "xl:h-dvh xl:overflow-y-auto" : ""}`}>
      <div className={`flex min-h-screen flex-col ${fullBleed ? "xl:h-full" : ""} lg:flex-row`}>
        <AppSidebar active={active} brand="MAJU" context={customerMobileEnabled ? liveCompanyName : ""} mobileWorkspace={mode === "customer" ? liveCompanyName : undefined} mobileTitle={customerMobileEnabled && !compactMapHome && !hidePageTitle && !hideMobileTitle ? title : undefined} groups={getCustomerNavigationGroups(showHoldModules, normalizedRole, features.pricing, features.storeOrdering, newOrderCount, features.orderFulfillment === true, rolePermissions, newInquiryCount, features.partnerReferrals === true, features.storeInquiries === true)} homeHref="/dashboard" mobileCompactHeader={customerMobileEnabled} mobileHeaderAction={customerMobileEnabled ? <button aria-label="알림 열기" className="relative grid h-11 w-11 place-items-center rounded-lg text-white/70" onClick={() => setMobileAlertsOpen(true)} type="button"><Bell className="h-5 w-5" />{typeof newOrderCount === "number" && newOrderCount > 0 ? <span className="absolute right-1 top-1 min-w-4 rounded-full bg-rose-600 px-1 text-xs font-black leading-4 text-white">{newOrderCount > 99 ? "99+" : newOrderCount}</span> : null}</button> : undefined} previewCompanyId={mode === "admin-preview" ? previewCompanyId : undefined} storageScope={sidebarScope} renderFooter={(collapsed) => (
          <div className={collapsed ? "flex flex-col items-center gap-2" : "flex flex-wrap items-center justify-between gap-2"}>
            {customerMobileEnabled && !collapsed ? <Link className="maju-button-secondary min-h-11 w-full justify-center lg:hidden" href="/mobile/today"><Smartphone className="h-4 w-4" />기사 화면</Link> : null}
            {/* 11/3: 회사명은 맨 아래 — 회사명 / 로그인한 사람 · 직책. 접었을 때는 로그아웃만. */}
            {!collapsed ? <div className="min-w-0">{mode === "customer" ? <Link aria-label={`${liveCompanyName || "회사"} · 회사 전환`} className="block truncate text-sm font-bold text-white hover:underline" href="/workspaces" title="눌러서 회사 전환">{liveCompanyName || "회사"}</Link> : <p className="truncate text-sm font-bold text-white">{liveCompanyName || "회사"}</p>}<p className="truncate text-xs font-semibold text-white/60">{liveUserName} · {roleLabel}</p></div> : null}
            {mode === "customer" ? <div className="flex shrink-0 items-center gap-1"><Link aria-label="설정" className="grid h-8 w-8 place-items-center rounded-md text-white/60 transition hover:bg-white/10 hover:text-white" href="/dashboard/settings/company" title="설정"><Settings className="h-4 w-4" /></Link>{!collapsed ? <Link aria-label="작업공간 전환" className="grid h-8 w-8 place-items-center rounded-md text-white/60 transition hover:bg-white/10 hover:text-white" href="/workspaces" title="작업공간 전환"><Building2 className="h-4 w-4" /></Link> : null}<CustomerAccountActions compact={collapsed} sidebar /></div> : null}
          </div>
        )} variant="customer" />

        <section className={`min-w-0 flex-1 ${fullBleed ? "xl:flex xl:h-full xl:min-h-0 xl:flex-col" : ""}`}>
          <header className={`${compactMapHome ? "hidden" : `${customerMobileEnabled ? "hidden lg:block" : "sticky top-0 z-20"}`} shrink-0 border-b border-slate-200 bg-white/95 backdrop-blur ${fullBleed ? "xl:static" : ""}`}>
            <div className={`flex flex-col gap-3 px-4 sm:px-4 xl:flex-row xl:h-14 xl:items-center xl:justify-between xl:py-0 ${hidePageTitle ? "py-2" : "py-3"}`}>
              {/* 11/4: '지도 OS'·직책 배지는 왼쪽 맨 아래(회사명 / 이름 · 직책)와 겹쳐 뺐습니다. */}{!hidePageTitle ? <div className="min-w-0"><div className="flex min-w-0 items-center gap-1.5"><h1 className="truncate text-base font-bold tracking-[-0.02em] text-slate-950 sm:text-xl">{title}</h1>{subtitle ? <InfoTooltip text={subtitle} /> : null}</div></div> : <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2"><span className="text-sm font-semibold text-slate-900">{getCustomerWorkspaceLabel(active)}</span></div>}{headerNav ? <div className="min-w-0 flex-1 overflow-x-auto xl:px-4 [&_nav]:border-b-0">{headerNav}</div> : null}
              <div className={`flex max-w-full flex-wrap items-center gap-1.5 sm:gap-2 ${hidePageTitle ? "justify-start sm:justify-end xl:w-auto" : ""}`}>{mode === "customer" ? <Link className={`maju-button-secondary h-8 shrink-0 px-2.5 text-xs shadow-none ${customerMobileEnabled ? "hidden xl:inline-flex" : ""}`} href="/mobile/today" title="기사 화면 열기"><Smartphone className="h-4 w-4" /><span className={customerMobileEnabled ? "" : "hidden xl:inline"}>기사 화면</span></Link> : null}{notificationScope && features.orderLiveUpdates && alerts.error ? <span role="alert" className="text-xs text-rose-700">{alerts.error}</span> : null}{rightAction}</div>
            </div>
          </header>
          {customerMobileEnabled && headerNav ? <div className="relative border-b border-slate-200 bg-white lg:hidden"><div className="overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&_nav]:min-w-max [&_nav]:border-b-0">{headerNav}</div><span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-white via-white/80 to-transparent" data-testid="customer-mobile-nav-fade" /></div> : null}

          {mode === "admin-preview" ? <div className={`border-b border-amber-200 bg-amber-50/80 px-4 py-2.5 sm:px-4 ${fullBleed ? "shrink-0" : ""}`}><div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between"><div className="min-w-0"><p className="text-xs font-black text-amber-900">관리자 미리보기 모드</p><p className="mt-0.5 text-xs font-bold leading-5 text-amber-800">현재 화면은 고객사 운영 화면을 관리자 권한으로 확인하는 모드입니다. 계정, 권한, 고객사 생성·수정은 어드민에서 관리하세요.</p></div><div className="flex flex-wrap gap-2"><Link className="inline-flex min-h-11 items-center justify-center rounded-md bg-amber-900 px-3 text-xs font-black text-white transition hover:bg-amber-950" href="/admin/companies">고객사 관리로 돌아가기</Link><Link className="inline-flex min-h-11 items-center justify-center rounded-md border border-amber-200 bg-white px-3 text-xs font-black text-amber-900 transition hover:bg-amber-100" href="/admin">관리자 홈</Link></div></div></div> : null}
          <div className={`${fullBleed ? "flex w-full flex-col px-3 py-2 sm:px-4 xl:min-h-0 xl:flex-1 xl:overflow-y-auto xl:py-2" : `w-full px-4 ${customerMobileEnabled ? "py-3" : "py-4"} sm:px-5 lg:px-6 lg:py-5 xl:px-8`} ${customerMobileEnabled ? "pb-[calc(64px+env(safe-area-inset-bottom))] lg:pb-5" : ""}`}>
            {title !== "주문 알림 설정" ? <StaffOrderPushNotice scope={staffPushScope} mobileOnly /> : null}
            {children}
          </div>
        </section>
      </div>
      {customerMobileEnabled ? <CustomerMobileBottomNav active={active} /> : null}
      {mobileAlertsOpen ? <CustomerMobileAlerts count={newOrderCount} hasNewOrders={alerts.hasNewOrders} hasOrderChanges={alerts.hasOrderChanges} onClose={() => setMobileAlertsOpen(false)} /> : null}
    </main>
  );
}

const customerMobileItems = [
  { active: "dashboard", href: "/dashboard", icon: Home, label: "오늘" },
  { active: "revenue", href: "/orders", icon: ClipboardList, label: "주문" },
  // Reuse the existing customer course map; mobile does not maintain a second route state.
  { active: "routes-today", href: "/dashboard?routeMode=course&view=course", icon: Route, label: "코스" },
  { active: "settings", href: "/dashboard/settings/company", icon: Menu, label: "더보기" }
] as const;

function CustomerMobileBottomNav({ active }: { readonly active: CustomerWorkspaceKey }) {
  return <nav aria-label="고객사 모바일 메뉴" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur lg:hidden">{customerMobileItems.map((item) => { const selected = active === item.active; const Icon = item.icon; return <Link aria-current={selected ? "page" : undefined} className={`flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-bold ${selected ? "text-emerald-700" : "text-slate-500"}`} href={item.href} key={item.href}><Icon className="h-5 w-5" /><span>{item.label}</span></Link>; })}</nav>;
}

function CustomerMobileAlerts({ count, hasNewOrders, hasOrderChanges, onClose }: { readonly count: number | "unavailable" | undefined; readonly hasNewOrders: boolean; readonly hasOrderChanges: boolean; readonly onClose: () => void }) {
  const label = hasNewOrders && hasOrderChanges ? "새 주문·변경 알림" : hasOrderChanges ? "주문 변경 알림" : "새 주문";
  const message = count === "unavailable" ? "알림을 불러오지 못했습니다." : typeof count === "number" && count > 0 ? `확인할 ${label}이 ${count}건 있습니다.` : "새 주문 알림이 없습니다.";
  return <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-labelledby="customer-alerts-title"><button aria-label="알림 닫기" className="absolute inset-0 bg-slate-950/40" onClick={onClose} type="button" /><section className="absolute inset-x-0 bottom-0 rounded-t-lg bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl"><div className="flex items-center justify-between"><h2 className="text-lg font-black" id="customer-alerts-title">알림</h2><button aria-label="알림 닫기" className="grid h-10 w-10 place-items-center rounded-full bg-slate-100" onClick={onClose} type="button"><X className="h-5 w-5" /></button></div><p className="mt-5 rounded-lg bg-slate-50 px-4 py-5 text-sm font-bold text-slate-800">{message}</p><Link className="mt-4 flex min-h-14 items-center justify-center rounded-lg bg-emerald-700 px-4 text-base font-black text-white" href="/orders" onClick={onClose}>주문 확인하기</Link></section></div>;
}

function CustomerAccountActions({ compact = false, sidebar = false }: { readonly compact?: boolean; readonly sidebar?: boolean }) {
  async function logout() { await clearCurrentOrderPushSubscription(); await fetch("/api/customer/logout", { method: "POST" }); window.location.href = "/dashboard/login"; }
  return <button aria-label="로그아웃" className={`${sidebar ? "inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-md border border-white/15 px-2 text-xs font-bold text-white/70 transition hover:bg-white/10 hover:text-white" : "maju-button-secondary h-8 shrink-0 px-2.5 text-xs shadow-none hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"} ${compact ? "w-9 px-0" : ""}`} onClick={logout} title="로그아웃" type="button"><LogOut className="h-4 w-4" /><span className={compact ? "sr-only" : sidebar ? "" : "hidden 2xl:inline"}>로그아웃</span></button>;
}
