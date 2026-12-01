"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Camera, ClipboardList, History, Map, Target } from "lucide-react";
import { KakaoAddressMap, type KakaoMapMarker } from "@/components/kakao-address-map";
import { BottomNav, BottomSheet, type SheetHeight } from "@/components/ui/mobile";
import { mobileNavItems } from "@/lib/mobile/nav-items";

type DriverStop = {
  readonly address?: string;
  readonly completed: boolean;
  readonly id: string;
  readonly name: string;
  readonly order: number;
  readonly point?: { readonly lat: number; readonly lng: number } | null;
  readonly region: string;
};

export function MobileDriverRouteWorkspace({
  children,
  canAccessSales = false,
  driverName,
  selectedStopId,
  stops,
  shellV2 = false,
  vehicleLabel
}: {
  readonly children: ReactNode;
  readonly canAccessSales?: boolean;
  readonly driverName: string;
  readonly selectedStopId?: string;
  readonly stops: readonly DriverStop[];
  readonly shellV2?: boolean;
  readonly vehicleLabel?: string;
}) {
  const [height, setHeight] = useState<SheetHeight>("large");
  const [mapOpen, setMapOpen] = useState(false);
  const completedCount = stops.filter((stop) => stop.completed).length;
  const markers = useMemo<KakaoMapMarker[]>(() => stops.map((stop) => ({
    address: stop.address || stop.region,
    completed: stop.completed,
    id: stop.id,
    label: String(stop.order),
    ...(stop.point ?? {}),
    name: stop.name,
    tone: "customer",
    x: 0,
    y: 0
  })), [stops]);

  return (
    <section className="relative h-[100dvh] w-full overflow-hidden bg-slate-100" data-testid="driver-route-workspace">
      {mapOpen ? (
        <KakaoAddressMap
          focusedMarkerId={selectedStopId}
          mapClassName="h-full w-full"
          markers={markers}
          showList={false}
        />
      ) : null}

      <div className="pointer-events-none fixed inset-x-0 top-0 z-40 mx-auto flex max-w-[480px] items-center justify-between gap-2 px-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
        <span className="pointer-events-auto rounded-full bg-slate-950/90 px-3 py-2 text-xs font-bold text-white shadow-lg">
          운행 중 · {vehicleLabel || driverName}
        </span>
        <button
          aria-expanded={mapOpen}
          className="pointer-events-auto min-h-11 rounded-full bg-white px-4 py-2 text-xs font-bold text-slate-900 shadow-lg ring-1 ring-slate-200"
          onClick={() => {
            setMapOpen((open) => !open);
            setHeight(mapOpen ? "large" : "medium");
          }}
          type="button"
        >
          {mapOpen ? "지도 접기" : "지도 보기"}
        </button>
      </div>

      <BottomSheet aboveBottomNav height={height} mode="docked" onHeightChange={setHeight} title="지금 할 일">
        <div className="mb-3" aria-label={`배송 진행 ${completedCount}/${stops.length}`}>
          <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>{completedCount}곳 완료</span><span>{Math.max(0, stops.length - completedCount)}곳 남음</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-teal-600 transition-[width]" style={{ width: `${stops.length ? completedCount / stops.length * 100 : 0}%` }} />
          </div>
        </div>
        {children}
      </BottomSheet>

      <div className="fixed inset-x-0 bottom-0 z-[80] mx-auto max-w-[480px]">
        <BottomNav
          ariaLabel="기사 하단 메뉴"
          center={shellV2 ? { href: "/mobile/field", icon: <Camera className="h-7 w-7" />, label: "현장 기록" } : undefined}
          items={shellV2 ? mobileNavItems(canAccessSales).map(item => ({ ...item, active: item.key === "today", icon: item.key === "today" ? <ClipboardList className="h-5 w-5" /> : item.key === "map" ? <Map className="h-5 w-5" /> : item.key === "leads" ? <Target className="h-5 w-5" /> : <History className="h-5 w-5" /> })) : [
            { active: true, href: "/mobile/today", icon: <ClipboardList className="h-5 w-5" />, label: "오늘 코스" },
            { href: "/mobile/today#delivery-history", icon: <History className="h-5 w-5" />, label: "배송 기록" },
            { href: "/mobile", icon: <Target className="h-5 w-5" />, label: "더보기" }
          ]}
        />
      </div>
    </section>
  );
}
