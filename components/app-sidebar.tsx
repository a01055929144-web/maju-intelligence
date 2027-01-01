"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { ChevronDown, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import type { MouseEventHandler, ReactNode } from "react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { MajuLogo, MajuLogoMark } from "@/components/brand/maju-logo";

export type AppSidebarItem = {
  readonly active: string;
  readonly badge?: string;
  readonly children?: readonly AppSidebarItem[];
  readonly href: string;
  readonly icon: LucideIcon;
  readonly label: string;
};

export type AppSidebarGroup = {
  readonly label: string;
  readonly items: readonly AppSidebarItem[];
};

type AppSidebarProps = {
  readonly active?: string;
  readonly brand: string;
  readonly context: string;
  /** 2026-12-15 휴대폰 고정값: 고객사 휴대폰 머리줄(검은 줄)에 로고 대신 화면 제목. 높이는 그대로(머리 영역 ≤72px). */
  readonly mobileTitle?: string;
  readonly mobileWorkspace?: string;
  readonly groups: readonly AppSidebarGroup[];
  readonly homeHref: string;
  readonly mobileCompactHeader?: boolean;
  readonly mobileHeaderAction?: ReactNode;
  readonly previewCompanyId?: string;
  readonly renderFooter?: (collapsed: boolean) => ReactNode;
  readonly storageScope?: string;
  readonly variant: "admin" | "customer";
};

// 11/3: 페이지를 옮길 때마다 사이드바가 새로 그려지며 접힘 상태가 풀렸다 다시 접히던 문제.
// 같은 탭 안에서는 모듈 메모리에 마지막 상태를 들고 있다가 첫 렌더부터 그대로 씁니다(브라우저 저장은 새로고침 대비).
const sidebarMemory: { collapsed?: boolean; closedGroups: Record<string, string[]> } = { closedGroups: {} };
const COLLAPSED_KEY = "maju:sidebar-collapsed:v1";

export function AppSidebar({ active, brand, context, groups, mobileTitle, mobileWorkspace, homeHref, mobileCompactHeader = false, mobileHeaderAction, previewCompanyId, renderFooter, storageScope, variant }: AppSidebarProps) {
  const groupStorageKey = storageScope ? `maju:sidebar-groups:v1:${variant}:${storageScope}` : "";
  const [savedCollapse, setCollapsedState] = useState(() => sidebarMemory.collapsed ?? false);
  const [desktop, setDesktop] = useState(false);
  const collapsed = savedCollapse && (!mobileWorkspace || desktop);
  useEffect(() => {
    if (!mobileWorkspace || !savedCollapse || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(min-width: 1024px)");
    const sync = () => setDesktop(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [mobileWorkspace, savedCollapse]);
  const [closedGroups, setClosedGroups] = useState<string[]>(() => sidebarMemory.closedGroups[groupStorageKey || variant] || []);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [currentSearch, setCurrentSearch] = useState("");
  const pathname = usePathname();
  const admin = variant === "admin";
  const asideTone = admin ? "border-violet-950 bg-[#2E1065]" : "border-slate-800 bg-[#111827]";
  useEffect(() => {
    if (sidebarMemory.collapsed !== undefined) return;
    try {
      const saved = localStorage.getItem(COLLAPSED_KEY) === "1";
      sidebarMemory.collapsed = saved;
      if (saved) setCollapsedState(true);
    } catch { sidebarMemory.collapsed = false; }
  }, []);

  const setCollapsed = (value: boolean) => {
    sidebarMemory.collapsed = value;
    setCollapsedState(value);
    try { localStorage.setItem(COLLAPSED_KEY, value ? "1" : "0"); } catch { /* Storage can be unavailable. */ }
  };

  useEffect(() => {
    const memoryKey = groupStorageKey || variant;
    if (sidebarMemory.closedGroups[memoryKey]) {
      setClosedGroups(sidebarMemory.closedGroups[memoryKey]);
      return;
    }
    if (!groupStorageKey) return;
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(groupStorageKey) || "[]");
      const list = Array.isArray(saved) ? saved.filter((value): value is string => typeof value === "string") : [];
      sidebarMemory.closedGroups[memoryKey] = list;
      setClosedGroups(list);
    } catch { setClosedGroups([]); }
  }, [groupStorageKey, variant]);

  const toggleGroup = (label: string) => {
    setClosedGroups((current) => {
      const next = current.includes(label) ? current.filter((value) => value !== label) : [...current, label];
      sidebarMemory.closedGroups[groupStorageKey || variant] = next;
      if (groupStorageKey) try { localStorage.setItem(groupStorageKey, JSON.stringify(next)); } catch { /* Storage can be unavailable. */ }
      return next;
    });
  };

  useEffect(() => {
    const syncSearch = () => setCurrentSearch(window.location.search);
    syncSearch();
    window.addEventListener("popstate", syncSearch);
    return () => window.removeEventListener("popstate", syncSearch);
  }, [pathname]);

  const scopedHref = (href: string) => {
    if (!previewCompanyId) return href;
    if (href.startsWith("/dashboard/settings")) return "/admin/companies";

    const [hrefWithoutHash, hash = ""] = href.split("#");
    const [path, query = ""] = hrefWithoutHash.split("?");
    const params = new URLSearchParams(query);
    params.set("companyId", previewCompanyId);
    return `${path}?${params.toString()}${hash ? `#${hash}` : ""}`;
  };

  return (
    <aside className={`shrink-0 border-b text-white transition-[width] duration-75 lg:sticky lg:top-0 lg:h-dvh lg:overflow-hidden lg:border-b-0 lg:border-r ${collapsed ? "lg:w-[72px]" : "lg:w-[256px]"} ${asideTone}`}>
      <div className="flex h-full flex-col">
        <div className={`border-b border-white/10 ${collapsed ? "flex flex-col items-center gap-2 px-2 py-3" : `${mobileCompactHeader ? "px-3 py-1.5" : "px-4 py-4"} lg:px-4 lg:py-4 xl:flex xl:h-[72px] xl:items-center xl:py-0`}`}>
          {collapsed ? (
            <>
              <Link className="flex items-center justify-center" href={scopedHref(homeHref)} title={brand}>
                <MajuLogoMark tone={admin ? "admin" : "default"} />
              </Link>
              <button aria-label="사이드바 펼치기" className="hidden h-8 w-8 items-center justify-center rounded-lg border border-white/15 text-white/70 transition hover:bg-white/10 hover:text-white lg:inline-flex" onClick={() => setCollapsed(false)} type="button">
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            </>
          ) : (
            <div className="flex w-full items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-3">
                <Link className={`${mobileTitle || mobileWorkspace ? "hidden lg:flex" : "flex"} min-w-0 items-center gap-3`} href={scopedHref(homeHref)}>
                  <MajuLogo caption={context || undefined} onDark tone={admin ? "admin" : "default"} wordmark={brand} />
                </Link>
                {mobileTitle || mobileWorkspace ? <>
                  <Link aria-label={`${brand} 홈`} className="-ml-1 grid h-11 w-11 shrink-0 place-items-center lg:hidden" href={scopedHref(homeHref)}><MajuLogoMark tone={admin ? "admin" : "default"} /></Link>
                  <div className="min-w-0 lg:hidden">
                  {mobileWorkspace ? (
                    <Link href="/workspaces" aria-label={mobileWorkspace + " · 회사 전환"} className="flex min-h-11 min-w-0 flex-col justify-center">
                      {mobileTitle && <h1 className="truncate text-lg font-bold leading-6 text-white">{mobileTitle}</h1>}
                      <span className="flex min-w-0 items-center gap-1 text-sm font-semibold leading-5">
                        <span className="truncate">{mobileWorkspace}</span><ChevronDown aria-hidden className="size-4 shrink-0" />
                      </span>
                    </Link>
                  ) : <>
                    <h1 className="truncate text-lg font-bold leading-6 text-white">{mobileTitle}</h1>
                    {context && <p className="truncate text-xs font-medium text-white/60">{context}</p>}
                  </>}
                </div>
                </> : null}
              </div>
              <button aria-label="사이드바 접기" className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 text-white/70 transition hover:bg-white/10 hover:text-white lg:inline-flex" onClick={() => setCollapsed(true)} type="button">
                <PanelLeftClose className="h-4 w-4" />
              </button>
              <div className="flex shrink-0 items-center gap-1 lg:hidden">
                {mobileHeaderAction}
                <button aria-expanded={mobileMenuOpen} aria-label={mobileMenuOpen ? "메뉴 닫기" : "메뉴 열기"} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/15 text-white/70 transition hover:bg-white/10 hover:text-white" onClick={() => setMobileMenuOpen((value) => !value)} type="button">
                  {mobileMenuOpen ? <PanelLeftClose className="h-5 w-5" /> : <PanelLeftOpen className="h-5 w-5" />}
                </button>
              </div>
            </div>
          )}
        </div>

        <nav aria-label={admin ? "관리자 메뉴" : "주요 작업공간"} className={`${mobileMenuOpen ? "flex" : "hidden"} maju-sidebar-scroll min-h-0 max-h-[min(60dvh,32rem)] flex-1 flex-col overflow-y-auto overscroll-contain px-3 pb-3 pt-3 lg:flex lg:max-h-none`}>
          {groups.map((group) => {
            const groupSelected = group.items.some((item) => isItemSelected(item, pathname, currentSearch, active));
            if (variant === "customer" && group.label === "오늘") {
              return (
                <div className="border-b border-white/10 pb-3" key={group.label}>
                  {group.items.map((item) => (
                    <SidebarItem activeFallback={active} collapsed={collapsed} currentSearch={currentSearch} item={item} key={item.href} pathname={pathname} scopedHref={scopedHref} setCurrentSearch={setCurrentSearch} variant={variant} />
                  ))}
                </div>
              );
            }
            return (
              // 11/3: 좌우로 접은 상태에서 <details>에 summary가 없으면 브라우저가 "세부 정보"를 그려서, 접힘 상태는 div로 그립니다.
              collapsed ? (
                <div className={`border-b border-white/10 py-3 last:border-b-0 ${group.label === "설정" ? "mt-auto" : ""}`} key={group.label}>
                  <div className="space-y-1">
                    {group.items.map((item) => (
                      <SidebarItem activeFallback={active} collapsed currentSearch={currentSearch} item={item} key={`${group.label}-${item.label}`} pathname={pathname} scopedHref={scopedHref} setCurrentSearch={setCurrentSearch} variant={variant} />
                    ))}
                  </div>
                </div>
              ) :
              <details className={`group border-b border-white/10 py-3 last:border-b-0 ${group.label === "설정" ? "mt-auto" : ""}`} key={group.label} open={!closedGroups.includes(group.label)}>
                {!collapsed ? (
                  <summary className={`mb-2 flex cursor-pointer list-none items-center gap-2 px-2 text-xs font-semibold uppercase tracking-[0.08em] ${groupSelected ? "text-white/90" : "text-white/60"}`} onClick={(event) => { event.preventDefault(); toggleGroup(group.label); }}>
                    <span>{group.label}</span><span className="h-px min-w-0 flex-1 bg-white/10" /><ChevronDown className="h-3.5 w-3.5 transition group-open:rotate-180" />
                  </summary>
                ) : null}
                <div className="space-y-1">
                  {group.items.map((item) => (
                    <SidebarItem activeFallback={active} collapsed={collapsed} currentSearch={currentSearch} item={item} key={`${group.label}-${item.label}`} pathname={pathname} scopedHref={scopedHref} setCurrentSearch={setCurrentSearch} variant={variant} />
                  ))}
                </div>
              </details>
            );
          })}
        </nav>

        {renderFooter ? <div className={`${mobileMenuOpen ? "block" : "hidden"} border-t border-white/10 p-3 lg:block`}>{renderFooter(collapsed)}</div> : null}
      </div>
    </aside>
  );
}

function SidebarItem({ activeFallback, collapsed, currentSearch, item, pathname, scopedHref, setCurrentSearch, variant }: {
  readonly activeFallback?: string;
  readonly collapsed: boolean;
  readonly currentSearch: string;
  readonly item: AppSidebarItem;
  readonly pathname: string | null;
  readonly scopedHref: (href: string) => string;
  readonly setCurrentSearch: (value: string) => void;
  readonly variant: "admin" | "customer";
}) {
  const selected = isItemSelected(item, pathname, currentSearch, activeFallback);
  if (item.children?.length) {
    const firstChild = item.children[0];
    if (collapsed) return <SidebarLink collapsed href={scopedHref(firstChild.href)} item={item} selected={selected} variant={variant} />;
    return (
      <div>
        <div className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-bold ${selected ? "text-white" : "text-white/70"}`}><item.icon className="h-4 w-4" /><span className="min-w-0 flex-1 truncate">{item.label}</span></div>
        <div className="ml-[26px] space-y-1 border-l border-white/10 pl-2.5">{item.children.map((child) => <SidebarItem activeFallback={activeFallback} collapsed={false} currentSearch={currentSearch} item={child} key={child.href} pathname={pathname} scopedHref={scopedHref} setCurrentSearch={setCurrentSearch} variant={variant} />)}</div>
      </div>
    );
  }
  const href = scopedHref(item.href);
  return <SidebarLink collapsed={collapsed} href={href} item={item} onClick={(event) => {
    const [hrefWithoutHash] = href.split("#");
    setCurrentSearch(hrefWithoutHash.includes("?") ? `?${hrefWithoutHash.split("?")[1]}` : "");
    if (href === "/leads" || href.startsWith("/leads?")) { event.preventDefault(); window.location.assign(href); }
  }} selected={selected} variant={variant} />;
}

function SidebarLink({ collapsed, href, item, onClick, selected, variant }: { readonly collapsed: boolean; readonly href: string; readonly item: AppSidebarItem; readonly onClick?: MouseEventHandler<HTMLAnchorElement>; readonly selected: boolean; readonly variant: "admin" | "customer" }) {
  const activeTone = variant === "admin" ? "bg-white/15 text-white ring-1 ring-inset ring-white/15" : "maju-nav-item-active";
  return (
    <Link aria-current={selected ? "page" : undefined} className={`maju-nav-item relative ${collapsed ? "justify-center" : ""} ${selected ? activeTone : "maju-nav-item-idle"}`} href={href} onClick={onClick} title={collapsed ? item.label : undefined}>
      {selected ? <span className="absolute left-0 top-2 h-6 w-1 rounded-r-full bg-white/80" /> : null}
      <item.icon className="h-4 w-4" />
      {!collapsed ? <span className="min-w-0 flex-1 truncate">{item.label}</span> : null}
      {!collapsed && item.badge ? <Badge className="bg-white px-1.5 py-0 text-xs text-slate-700">{item.badge}</Badge> : null}
    </Link>
  );
}

function isItemSelected(item: AppSidebarItem, pathname: string | null, currentSearch: string, activeFallback?: string): boolean {
  if (item.children?.length) return item.children.some((child) => isItemSelected(child, pathname, currentSearch, activeFallback));
  if (!pathname) return activeFallback === item.active;
  const [hrefWithoutHash] = item.href.split("#");
  const [hrefPath = "/", hrefQuery = ""] = hrefWithoutHash.split("?");
  if ((hrefPath === "/revenue/pricing" || hrefPath === "/dashboard" || hrefPath === "/admin") && pathname !== hrefPath) return false;
  // 11/3: 설정 하위 탭(권역·호차·문자 발송·보안·고급)은 왼쪽 '회사 정보'를 켭니다. 직원은 '직원·권한'.
  if (hrefPath === "/dashboard/settings/company" && pathname.startsWith("/dashboard/settings/") && !pathname.startsWith("/dashboard/settings/staff")) return true;
  if (hrefPath === "/" ? pathname !== "/" : pathname !== hrefPath && !pathname.startsWith(`${hrefPath}/`)) return false;
  const expected = new URLSearchParams(hrefQuery);
  const current = new URLSearchParams(currentSearch);
  return !expected.size || Array.from(expected.entries()).every(([key, value]) => current.get(key) === value);
}
