"use client";

import { Camera, ClipboardList, History, Map as MapIcon, Target } from "lucide-react";
import { BottomNav } from "@/components/ui/mobile/bottom-nav";
import { staffNavItems, type StaffNavKey } from "@/lib/mobile/staff-nav";

const icons: Record<StaffNavKey, React.ReactNode> = {
  history: <History className="h-5 w-5" />,
  map: <MapIcon className="h-5 w-5" />,
  sales: <Target className="h-5 w-5" />,
  today: <ClipboardList className="h-5 w-5" />
};

type Center = { readonly label: string; readonly href?: string; readonly onClick?: () => void };

/** 기사·영업 공용 아래 메뉴: 오늘 코스 · 영업 · (가운데 카메라) · 영업 지도 · 배송 기록. 영업 권한이 없으면 영업 칸 둘은 빠진다. */
export function MobileStaffBottomNav({ active, ariaLabel, center, sales }: { readonly active: StaffNavKey; readonly ariaLabel: string; readonly center?: Center; readonly sales: boolean }) {
  return <BottomNav
    ariaLabel={ariaLabel}
    center={center ? { ...center, icon: <Camera className="h-7 w-7" /> } : undefined}
    items={staffNavItems(sales).map((item) => ({ active: item.key === active, href: item.href, icon: icons[item.key], label: item.label }))}
  />;
}
