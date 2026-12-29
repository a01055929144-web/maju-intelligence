"use client";

import { prefetchMobileLeads } from "@/components/mobile/mobile-lead-cache";
import { MobileButton, MobileChip } from "@/components/ui/mobile/mobile-button";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { Camera, ClipboardList, History, Map, Target } from "lucide-react";
import { KakaoAddressMap, type KakaoMapMarker } from "@/components/kakao-address-map";
import { BottomNav, BottomSheet, type SheetHeight } from "@/components/ui/mobile";
import type { RolePermissionKey } from "@/domains/organization/role-settings";
import { mobileNavItems } from "@/lib/mobile/nav-items";
import { MobileStaffBottomNav } from "@/components/mobile-staff-bottom-nav";
import { Button } from "@/components/ui/button";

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
  rolePermissions,
  driverName,
  selectedStopId,
  stops,
  fieldRecordsEnabled = false,
  shellV2 = false,
  vehicleLabel
}: {
  readonly children: ReactNode;
  readonly canAccessSales?: boolean;
  readonly rolePermissions?: readonly RolePermissionKey[];
  readonly driverName: string;
  readonly selectedStopId?: string;
  readonly stops: readonly DriverStop[];
  readonly fieldRecordsEnabled?: boolean;
  readonly shellV2?: boolean;
  readonly vehicleLabel?: string;
}) {
  // 12/26: [오늘]을 보는 동안 리드를 미리 받아 둬서 [리드]·[지도]로 넘어갈 때 기다리지 않게.
  useEffect(() => {
    if (!canAccessSales) return;
    const timer = window.setTimeout(prefetchMobileLeads, 1500);
    return () => window.clearTimeout(timer);
  }, [canAccessSales]);

  const [height, setHeight] = useState<SheetHeight>("large");
  const [limit, setLimit] = useState(30);
  const [mapOpen, setMapOpen] = useState(false);
  const [selectedMapStopId, setSelectedMapStopId] = useState(selectedStopId);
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
  useEffect(() => setSelectedMapStopId(selectedStopId), [selectedStopId]);

  return (
    <section className="relative h-[100dvh] w-full overflow-hidden bg-slate-100" data-testid="driver-route-workspace">
      {mapOpen ? (
        <KakaoAddressMap
          focusedMarkerId={selectedMapStopId}
          mapClassName="h-full w-full"
          markers={markers}
          onMarkerClick={(marker) => {
            setSelectedMapStopId(marker.id);
            setHeight("medium");
          }}
          showList={false}
        />
      ) : null}

      {/* 12/27: 지도를 닫으면 시트가 위까지 올라와 떠 있는 줄을 가렸다 → 지도가 열렸을 때만 위에 띄우고, 닫혔을 땐 시트 안 첫 줄로. */}
      {mapOpen ? <div className="pointer-events-none fixed inset-x-0 top-0 z-40 mx-auto flex max-w-[480px] items-center justify-between gap-2 px-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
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
      </div> : null}

      <BottomSheet aboveBottomNav height={height} mode="docked" onHeightChange={setHeight} title="지금 할 일">
        {mapOpen ? null : <div className="mb-3 flex items-center justify-between gap-2">
          <span className="min-w-0 truncate rounded-full bg-slate-950/90 px-3 py-2 text-xs font-bold text-white">운행 중 · {vehicleLabel || driverName}</span>
        <MobileButton
          aria-expanded={false}
          className="shrink-0 text-xs"
          onClick={() => {
            setMapOpen(true);
            setHeight("medium");
          }}
          size="sm"
          variant="secondary"
        >
          지도 보기
        </MobileButton>
        </div>}
        {shellV2 ? <div className="mb-3 grid grid-cols-5 gap-1" aria-label="지도 목록 종류">
          <MobileChip className="min-w-0 justify-center whitespace-nowrap px-1 text-xs" selected type="button">정류장</MobileChip>
          <Link className="mobile-chip grid min-h-[44px] place-items-center whitespace-nowrap rounded-full text-xs font-bold" href="/mobile/map?tab=new">새 매장</Link>
          <Link className="mobile-chip grid min-h-[44px] place-items-center whitespace-nowrap rounded-full text-xs font-bold" href="/mobile/map?tab=sales">기존</Link>
          <Link className="mobile-chip grid min-h-[44px] place-items-center whitespace-nowrap rounded-full text-xs font-bold" href="/mobile/map?tab=route">가는 길</Link>
          <Link className="mobile-chip grid min-h-[44px] place-items-center whitespace-nowrap rounded-full text-xs font-bold" href="/mobile/map?tab=reminder">리마인드</Link>
        </div> : null}
        <div className="mb-3" aria-label={`배송 진행 ${completedCount}/${stops.length}`}>
          <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>{completedCount}곳 완료</span><span>{Math.max(0, stops.length - completedCount)}곳 남음</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-teal-600 transition-[width]" style={{ width: `${stops.length ? completedCount / stops.length * 100 : 0}%` }} />
          </div>
        </div>
        {shellV2 && mapOpen ? <div className="mb-3 space-y-2" aria-label="배송 정류장 목록">
          {stops.slice(0, limit).map((stop) => (
            <Link
              aria-current={stop.id === selectedMapStopId ? "true" : undefined}
              className="block min-h-14 rounded-lg border px-3 py-2 text-left"
              href={`/mobile/today?customer=${encodeURIComponent(stop.id)}#selected-customer`}
              key={stop.id}
              onClick={() => setSelectedMapStopId(stop.id)}
            >
              <span className="block text-sm font-semibold">{stop.order}. {stop.name}</span>
              <span className="block truncate text-xs text-slate-500">{stop.address || stop.region}</span>
            </Link>
          ))}
          {stops.length > limit ? <Button className="w-full" size="touch" variant="outline" onClick={() => setLimit((value) => value + 30)} type="button">더 보기</Button> : null}
          {!stops.length ? <p className="rounded-lg border border-dashed p-3 text-center text-xs text-slate-500">오늘 배정된 정류장이 없습니다.</p> : null}
        </div> : null}
        {children}
      </BottomSheet>

      <div className="fixed inset-x-0 bottom-0 z-[80] mx-auto max-w-[480px]">
        {/* 12/15 D-M5: 기사·영업 아래 메뉴 통일(MobileStaffBottomNav). 없는 화면으로 가던 "더보기"(/mobile → 다시 오늘 코스) 없앰. */}
        {shellV2 ? <BottomNav
          ariaLabel="기사 하단 메뉴"
          center={{ href: "/mobile/field", icon: <Camera className="h-7 w-7" />, label: "현장 기록" }}
          items={mobileNavItems(canAccessSales, rolePermissions).map(item => ({ ...item, active: item.key === "today", icon: item.key === "today" ? <ClipboardList className="h-5 w-5" /> : item.key === "map" ? <Map className="h-5 w-5" /> : item.key === "leads" ? <Target className="h-5 w-5" /> : <History className="h-5 w-5" /> }))}
        /> : <MobileStaffBottomNav active="today" ariaLabel="기사 하단 메뉴" center={fieldRecordsEnabled ? { href: "/mobile/field", label: "현장 기록" } : undefined} sales={canAccessSales} />}
      </div>
    </section>
  );
}
