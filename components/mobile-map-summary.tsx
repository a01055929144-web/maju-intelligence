"use client";

import { MobileButton } from "@/components/ui/mobile/mobile-button";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";

type MobileMapSummaryProps = {
  customerCount: number;
  leadCount: number;
  leadsVisible: boolean;
  controlsOpen: boolean;
  salesRegionsConfigured: boolean | null;
  onOpenSalesArea: () => void;
  onToggleControls: () => void;
};

export function MobileMapSummary({
  customerCount,
  leadCount,
  leadsVisible,
  controlsOpen,
  salesRegionsConfigured,
  onOpenSalesArea,
  onToggleControls
}: MobileMapSummaryProps) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-2 lg:hidden">
      <div className="min-w-0">
        <p className="truncate text-sm font-black text-slate-950">지도 현황 · 거래처 {customerCount}곳</p>
        <p className="truncate text-xs font-semibold text-slate-500">
          {salesRegionsConfigured === false
            ? "영업 지역 미설정 · 기존 리드 전체 표시"
            : leadsVisible
              ? `리드 ${leadCount}곳 표시`
              : "리드 숨김 · 거래처 중심"}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <MobileButton
          className="text-xs" size="sm" variant="warning"
          onClick={onOpenSalesArea}
          type="button"
        >
          지역 선택
        </MobileButton>
        <Button
          aria-controls="map-mobile-filters"
          aria-expanded={controlsOpen}
          className="flex text-xs font-black" size="touch" variant="outline"
          onClick={onToggleControls}
          type="button"
        >
          필터
          <ChevronDown className={`h-3.5 w-3.5 transition ${controlsOpen ? "rotate-180" : ""}`} />
        </Button>
      </div>
    </div>
  );
}
