"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Bell, ShoppingCart, ChevronLeft, Gift, MoreHorizontal, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AppSidebar } from "@/components/app-sidebar";
import { storeNavigationGroups, storeViewFrom } from "@/lib/store-navigation";
import { BottomNav, BottomSheet, MobileShell } from "@/components/ui/mobile";
import { StoreLogoutButton } from "@/components/store-logout-button";
import { LogoutAllLink } from "@/components/logout-all-link";
import { MajuInstallButton } from "@/components/maju-install-button";

/** 매장 공통 틀: PC 사이드바와, 허용된 회사의 휴대폰 상단·하단 탭. */
export function StoreAppShell({ children, benefitsHref, mobile, mobileShellV2 = false, signedIn = false, stores = [], selectedStore }: {
  children: ReactNode;
  /** 매장 로그인 상태면 사이드바 맨 아래에 로그아웃(ST-1). */
  signedIn?: boolean;
  benefitsHref?: string;
  stores?: Array<{ key: string; name: string; href: string }>;
  selectedStore?: string;
  mobile?: { storeName: string };
  mobileShellV2?: boolean;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const pathname = usePathname();
  const params = useSearchParams();
  // 화면 안 버튼(주문하기 등)이 탭을 바꾸면 store:tab 이벤트로 강조만 따라간다. 주소의 ?view=가 바뀌면 그쪽이 우선.
  const viewParam = params.get("view");
  const [picked, setPicked] = useState<{ view: string; from: string | null } | null>(null);
  const active = picked && picked.from === viewParam ? storeViewFrom(picked.view) : storeViewFrom(viewParam);
  useEffect(() => {
    const onTab = (event: Event) => setPicked({ view: String((event as CustomEvent).detail), from: viewParam });
    window.addEventListener("store:tab", onTab);
    return () => window.removeEventListener("store:tab", onTab);
  }, [viewParam]);
  // 매장 주소 토큰은 #뒤에 있고, 구성원 확인은 companyId·storeAccountId 쿼리에 있다. 메뉴 이동에서 둘 다 지키지 않으면 인증이 풀린다.
  const [hash, setHash] = useState("");
  useEffect(() => {
    const read = () => setHash(window.location.hash);
    read(); window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  useEffect(() => {
    if (!selectedStore || (hash && hash !== "#store-address-management")) return;
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `maju_store_choice=${encodeURIComponent(selectedStore)}; Path=/store; Max-Age=2592000; SameSite=Lax${secure}`;
  }, [hash, selectedStore]);
  const groups = useMemo(() => storeNavigationGroups.map((group) => ({
    ...group,
    items: group.items.map((item) => {
      const next = new URLSearchParams(params.toString());
      next.set("view", item.active);
      next.delete("document");
      // 12/28 대표 "주문 내역·내 매장이 안 눌림": 주문하기(#단가표 토큰)로 들어온 뒤 메뉴가 #토큰을 그대로 붙이면
      // 화면이 계속 그 단가표 주문 화면에 머문다. 로그인한 매장은 주문 메뉴만 토큰을 지키고, 나머지는 매장 화면(구성원 확인)으로.
      const keepHash = !signedIn || item.active === "order" || hash === "#store-address-management";
      return { ...item, href: `/store?${next.toString()}${keepHash ? hash : ""}` };
    }),
  })), [params, hash, signedIn]);
  const currentStore = stores.find(store => store.key === selectedStore) ?? (stores.length === 1 ? stores[0] : undefined);
  const [choosing, setChoosing] = useState(false);
  // activate·members 같은 하위 화면은 틀 없이 그대로.
  if (pathname !== "/store") return <>{children}</>;
  const benefitItem = benefitsHref && signedIn ? { active: "benefits", label: "제휴 혜택", href: benefitsHref, icon: Gift } : null;
  const sidebarGroups = benefitItem ? [...groups, { label: "제휴", items: [benefitItem] }] : groups;
  const mobileItems = groups[0].items.filter(item => item.active !== "data").map(item => {
    const Icon = item.icon;
    return {
      href: item.href,
      icon: <Icon aria-hidden className="h-5 w-5" />,
      active: item.active === active || (item.active === "info" && active === "data"),
      label: item.active === "info" ? "내 매장" : item.label,
    };
  });
  const bottomNav = <BottomNav ariaLabel="매장 메뉴" items={mobileItems} center={benefitItem ? {
    label: "더보기", icon: <MoreHorizontal aria-hidden className="h-5 w-5" />, onClick: () => setMoreOpen(true),
  } : undefined} />;
  const title = active === "data" ? "원가관리" : mobileItems.find(item => item.active)?.label ?? "홈";
  const homeHref = mobileItems[0].href;
  const switcher = (collapsed: boolean) => currentStore && stores.length > 1 && (!hash || hash === "#store-address-management") ? (
    <Button type="button" variant="ghost" aria-label={`매장 고르기: ${currentStore.name}`} className="min-h-11 min-w-0 max-w-full" onClick={() => setChoosing(true)}>
      <Store aria-hidden className="size-5 shrink-0" /><span className={collapsed ? "sr-only" : "truncate"}>{currentStore.name}</span>
    </Button>
  ) : <span className={collapsed ? "sr-only" : "block max-w-full truncate text-sm"}>{currentStore?.name}</span>;
  const actions = signedIn && currentStore && <div className="ml-auto flex shrink-0">
    {mobile && <div className="max-w-32 self-center truncate sm:hidden">{switcher(false)}</div>}
    <Link href={groups[0].items.find(item => item.active === "info")!.href.split("#")[0] + "#store-alerts"} aria-label="알림 설정" className="grid size-11 place-items-center"><Bell aria-hidden className="size-5" /></Link>
    <Link href={groups[0].items.find(item => item.active === "order")!.href} aria-label="장바구니" className="grid size-11 place-items-center"><ShoppingCart aria-hidden className="size-5" /></Link>
  </div>;
  const content = <>{(active === "home" || active === "info") && <MajuInstallButton target="store" className="mx-4 mt-3" />}{children}</>;
  return (
    <div className="maju-app-bg min-h-screen text-slate-950">
      {choosing && <BottomSheet title="매장 고르기" height="small" onClose={() => setChoosing(false)}>
        {stores.map(store => <Link className="flex min-h-12 items-center break-all text-sm" key={store.key} href={store.href} aria-current={currentStore?.key === store.key ? "true" : undefined} onClick={() => setChoosing(false)}>{store.name}</Link>)}
      </BottomSheet>}
      {mobile && benefitItem && moreOpen && <BottomSheet title="더보기" height="small" onClose={() => setMoreOpen(false)}>
        <Link className="flex min-h-12 items-center gap-2 text-sm font-semibold" href={benefitItem.href}>
          <Gift aria-hidden className="h-5 w-5" />{benefitItem.label}
        </Link>
      </BottomSheet>}
      <div className="flex min-h-screen flex-col lg:flex-row">
        <div className="max-sm:hidden lg:contents">
          <AppSidebar active={active} brand="MAJU" context="매장" groups={sidebarGroups} homeHref={groups[0].items[0].href} storageScope="store" variant="customer"
            renderFooter={signedIn ? (collapsed) => <div className={collapsed ? "flex shrink-0 justify-center" : "flex shrink-0 flex-col items-start gap-2"}>{switcher(collapsed)}<StoreLogoutButton compact={collapsed} sidebar />{collapsed ? null : <LogoutAllLink className="text-white/60 hover:text-white" to="/store" />}</div> : undefined} />
        </div>
        <div className={`flex min-w-0 flex-1 flex-col ${mobileShellV2 ? "sm:[&>div>header]:hidden" : ""}`}>
          {signedIn && currentStore && <header className={`sticky top-0 z-20 flex min-h-14 items-center gap-2 border-b bg-white px-4 ${mobile ? "max-sm:hidden" : ""}`}>
            <h1 className="shrink-0 text-lg font-bold">{groups[0].items.find(item => item.active === active)?.label ?? title}</h1>
            <div className="min-w-0 lg:hidden">{switcher(false)}</div>{actions}
          </header>}
          {mobile && mobileShellV2 ? <MobileShell action={actions} backHref={active === "home" ? undefined : homeHref} bottom={<div className="fixed inset-x-0 bottom-0 z-40 sm:hidden">{bottomNav}</div>} title={<span className="block min-w-0"><span className="block truncate">{title}</span></span>}>
            {/* 12/28 대표 "아래 메뉴 고정·버튼 이동이 안 됨": 메뉴를 화면 아래에 고정하고, 안쪽 고정 바(주문 담기 등)는 이 높이만큼 위에 띄운다. */}
            <div className="w-full pb-[calc(4.5rem+env(safe-area-inset-bottom))] [--store-bottom-nav:calc(4.5rem+env(safe-area-inset-bottom))] max-sm:[&>main>header]:hidden max-sm:[&>main>nav]:hidden sm:pb-0 sm:[--store-bottom-nav:0px]">{content}</div>
          </MobileShell> : <>
          {mobile && <header className="sticky top-0 z-20 flex min-h-14 items-center gap-2 border-b border-slate-200 bg-white px-2 sm:hidden">
            {active !== "home" ? <Link aria-label="뒤로" className="grid h-11 w-11 place-items-center" href={homeHref}><ChevronLeft aria-hidden className="h-5 w-5" /></Link> : <span className="w-2" />}
            <div className="min-w-0"><h1 className="truncate text-lg font-bold">{title}</h1></div>{actions}
          </header>}
          <div className={`w-full ${mobile ? "pb-20 sm:pb-0" : ""}`}>{content}</div>
          {mobile && <div className="fixed inset-x-0 bottom-0 z-30 sm:hidden">{bottomNav}</div>}
          </>}
        </div>
      </div>
    </div>
  );
}
