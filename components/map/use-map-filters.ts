"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PermitLeadType } from "@/domains/lead/map-filters";
import { usePrompt } from "@/components/ui/confirm-dialog";
import { hasStoreAreaFilter, type StoreAreaFilter } from "@/domains/lead/store-area";
import { parseMapFilterPresetFilters, type MapFilterPresetFilters } from "@/lib/map-filter-presets";

// M3b: 지도 리드 필터 상태와 저장 필터(프리셋)를 한 곳에. 계산은 domains/lead/map-filters.ts, 화면은 map-filters-bar.tsx.
// 돌려주는 묶음은 useMemo로 고정한다(매 렌더 새 객체로 지도·목록 전체가 다시 그려지지 않게).
export type MapFilterPopKey = "region" | "industry" | "size" | "date" | "stage" | "more";

type Params = {
  readonly initialLeadType: "all" | PermitLeadType;
  readonly gradeFilter: MapFilterPresetFilters["gradeFilter"];
  readonly setGradeFilter: (value: MapFilterPresetFilters["gradeFilter"]) => void;
  readonly excludeClosedStores: boolean;
  readonly setExcludeClosedStores: (value: boolean) => void;
};

export function useMapFilters({ excludeClosedStores, gradeFilter, initialLeadType, setExcludeClosedStores, setGradeFilter }: Params) {
  // 필터 칩 팝오버(한 번에 하나만 열림). left/top은 필터 줄 기준 px.
  const { prompt, promptDialog } = usePrompt();
  const [mapFilterPop, setMapFilterPop] = useState<"" | MapFilterPopKey>("");
  const [mapFilterPopLeft, setMapFilterPopLeft] = useState(0);
  const [mapFilterPopTop, setMapFilterPopTop] = useState(48);
  const mapFilterPopRef = useRef<HTMLDivElement>(null);
  const [mapLeadIndustryFilter, setMapLeadIndustryFilter] = useState("");
  const [mapLeadStageFilter, setMapLeadStageFilter] = useState("");
  const [mapLeadAreaRange, setMapLeadAreaRange] = useState<StoreAreaFilter>({});
  const [mapLeadReminderOnly, setMapLeadReminderOnly] = useState(false);
  const [mapLeadTypeFilter, setMapLeadTypeFilter] = useState<"all" | PermitLeadType>(initialLeadType);
  const [mapLeadOpenDateStart, setMapLeadOpenDateStart] = useState("");
  const [mapLeadOpenDateEnd, setMapLeadOpenDateEnd] = useState("");
  // 날짜 입력칸은 입력할 때마다 바로 필터링하지 않고 "조회"를 눌러야 실제 필터(Applied)에 반영(Draft/Applied 분리).
  const [mapLeadOpenDateStartDraft, setMapLeadOpenDateStartDraft] = useState("");
  const [mapLeadOpenDateEndDraft, setMapLeadOpenDateEndDraft] = useState("");
  const [mapFilterPresets, setMapFilterPresets] = useState<Array<{ id: string; name: string; filters: MapFilterPresetFilters }>>([]);
  const [mapFilterPresetEnabled, setMapFilterPresetEnabled] = useState(false);
  const [selectedMapFilterPresetId, setSelectedMapFilterPresetId] = useState("");
  const [mapFilterPresetBusy, setMapFilterPresetBusy] = useState(false);
  // 숨김(제외) 리드·폐업 리드(CC-46-4, 기본 제외) 보기.
  const [showDismissedLeadsOnMap, setShowDismissedLeadsOnMap] = useState(false);
  const [showRejectedLeadsOnMap, setShowRejectedLeadsOnMap] = useState(false); // 거절함 보기(CC-50)
  const [showClosedLeadsOnMap, setShowClosedLeadsOnMap] = useState(false);
  const [mapLeadRegionSigungu, setMapLeadRegionSigungu] = useState("");
  const [mapLeadRegionDong, setMapLeadRegionDong] = useState("");

  const selectMapLeadRegionSigungu = useCallback((next: string) => {
    setMapLeadRegionSigungu((current) => (current === next ? "" : next));
    setMapLeadRegionDong("");
  }, []);

  const resetLeadFilters = useCallback(() => {
    setMapLeadTypeFilter("all");
    setMapLeadIndustryFilter("");
    setMapLeadStageFilter("");
    setMapLeadAreaRange({});
    setMapLeadReminderOnly(false);
    setMapLeadRegionSigungu("");
    setMapLeadRegionDong("");
    setMapLeadOpenDateStart("");
    setMapLeadOpenDateEnd("");
    setMapLeadOpenDateStartDraft("");
    setMapLeadOpenDateEndDraft("");
  }, []);

  const leadFiltersActive = mapLeadTypeFilter !== "all" || Boolean(mapLeadIndustryFilter || mapLeadStageFilter || hasStoreAreaFilter(mapLeadAreaRange) || mapLeadReminderOnly || mapLeadOpenDateStart || mapLeadOpenDateEnd || mapLeadRegionSigungu || mapLeadRegionDong);

  const loadMapFilterPresets = useCallback(async () => {
    const response = await fetch("/api/map/filter-presets", { cache: "no-store" });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.enabled) {
      setMapFilterPresetEnabled(false);
      setMapFilterPresets([]);
      return;
    }
    setMapFilterPresetEnabled(true);
    const presets: Array<{ id: string; name: string; filters: MapFilterPresetFilters }> = [];
    for (const item of Array.isArray(payload.presets) ? payload.presets : []) {
      const filters = parseMapFilterPresetFilters(item?.filters);
      if (typeof item?.id === "string" && typeof item?.name === "string" && filters) presets.push({ id: item.id, name: item.name, filters });
    }
    setMapFilterPresets(presets);
  }, []);

  useEffect(() => { void loadMapFilterPresets(); }, [loadMapFilterPresets]);

  // 2026-12-15 대표 "지도 필터도 고정해놓으면 풀린다": 지금 고른 지도 리드 필터를 이 브라우저에 남기고 다시 열 때 되살린다.
  const MAP_FILTER_STORAGE_KEY = "maju:map-lead-filters:v1";
  const mapFiltersHydrated = useRef(false);
  const skipFirstMapFilterSave = useRef(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(MAP_FILTER_STORAGE_KEY) || "null") as null | Record<string, unknown>;
      if (saved && typeof saved === "object") {
        const text = (key: string) => (typeof saved[key] === "string" ? saved[key] as string : "");
        const flag = (key: string) => saved[key] === true;
        if (initialLeadType === "all" && ["all", "new", "sales"].includes(text("leadType"))) setMapLeadTypeFilter(text("leadType") as "all" | PermitLeadType);
        setMapLeadIndustryFilter(text("industry"));
        setMapLeadStageFilter(text("stage"));
        if (saved.areaRange && typeof saved.areaRange === "object") setMapLeadAreaRange(saved.areaRange as StoreAreaFilter);
        setMapLeadReminderOnly(flag("reminderOnly"));
        setMapLeadRegionSigungu(text("regionSigungu"));
        setMapLeadRegionDong(text("regionDong"));
        setMapLeadOpenDateStart(text("openDateStart")); setMapLeadOpenDateStartDraft(text("openDateStart"));
        setMapLeadOpenDateEnd(text("openDateEnd")); setMapLeadOpenDateEndDraft(text("openDateEnd"));
        setShowDismissedLeadsOnMap(flag("showDismissed"));
        setShowRejectedLeadsOnMap(flag("showRejected"));
        setShowClosedLeadsOnMap(flag("showClosed"));
      }
    } catch { /* 손상된 저장값은 무시 */ }
    // 같은 렌더의 저장 effect가 되살리기 전 기본값으로 덮어쓰지 않게 첫 저장은 건너뛴다.
    skipFirstMapFilterSave.current = true;
    mapFiltersHydrated.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 처음 한 번만 되살린다.
  }, []);
  useEffect(() => {
    if (!mapFiltersHydrated.current) return;
    if (skipFirstMapFilterSave.current) { skipFirstMapFilterSave.current = false; return; }
    try {
      window.localStorage.setItem(MAP_FILTER_STORAGE_KEY, JSON.stringify({
        leadType: mapLeadTypeFilter, industry: mapLeadIndustryFilter, stage: mapLeadStageFilter, areaRange: mapLeadAreaRange,
        reminderOnly: mapLeadReminderOnly, regionSigungu: mapLeadRegionSigungu, regionDong: mapLeadRegionDong,
        openDateStart: mapLeadOpenDateStart, openDateEnd: mapLeadOpenDateEnd,
        showDismissed: showDismissedLeadsOnMap, showRejected: showRejectedLeadsOnMap, showClosed: showClosedLeadsOnMap
      }));
    } catch { /* 저장 공간이 막힌 브라우저는 저장 없이 그대로 */ }
  }, [mapLeadTypeFilter, mapLeadIndustryFilter, mapLeadStageFilter, mapLeadAreaRange, mapLeadReminderOnly, mapLeadRegionSigungu, mapLeadRegionDong,
    mapLeadOpenDateStart, mapLeadOpenDateEnd, showDismissedLeadsOnMap, showRejectedLeadsOnMap, showClosedLeadsOnMap]);

  const applyMapFilterPreset = useCallback((presetId: string) => {
    setSelectedMapFilterPresetId(presetId);
    const preset = mapFilterPresets.find((item) => item.id === presetId);
    if (!preset) return;
    setGradeFilter(preset.filters.gradeFilter);
    setMapLeadAreaRange(preset.filters.areaRange);
    setMapLeadIndustryFilter(preset.filters.industry);
    setMapLeadStageFilter(preset.filters.stage);
    setMapLeadTypeFilter(preset.filters.leadType);
    setMapLeadReminderOnly(preset.filters.reminderOnly);
    setExcludeClosedStores(preset.filters.excludeClosedStores);
  }, [mapFilterPresets, setExcludeClosedStores, setGradeFilter]);

  const saveCurrentMapFilterPreset = useCallback(async () => {
    const name = (await prompt({ title: "지도 필터 저장", label: "필터 이름", placeholder: "예: 강남 신규 매장", required: true, confirmLabel: "저장" }))?.trim();
    if (!name) return;
    setMapFilterPresetBusy(true);
    try {
      const response = await fetch("/api/map/filter-presets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          filters: {
            areaRange: mapLeadAreaRange,
            excludeClosedStores,
            gradeFilter,
            industry: mapLeadIndustryFilter,
            leadType: mapLeadTypeFilter,
            reminderOnly: mapLeadReminderOnly,
            stage: mapLeadStageFilter
          } satisfies MapFilterPresetFilters
        })
      });
      if (response.ok) await loadMapFilterPresets();
    } finally {
      setMapFilterPresetBusy(false);
    }
  }, [excludeClosedStores, gradeFilter, loadMapFilterPresets, mapLeadAreaRange, mapLeadIndustryFilter, mapLeadReminderOnly, mapLeadStageFilter, mapLeadTypeFilter, prompt]);

  const removeSelectedMapFilterPreset = useCallback(async () => {
    if (!selectedMapFilterPresetId) return;
    setMapFilterPresetBusy(true);
    try {
      const response = await fetch("/api/map/filter-presets?id=" + encodeURIComponent(selectedMapFilterPresetId), { method: "DELETE" });
      if (response.ok) {
        setSelectedMapFilterPresetId("");
        await loadMapFilterPresets();
      }
    } finally {
      setMapFilterPresetBusy(false);
    }
  }, [loadMapFilterPresets, selectedMapFilterPresetId]);

  return useMemo(
    () => ({
      applyMapFilterPreset, leadFiltersActive, mapFilterPop, mapFilterPopLeft, mapFilterPopRef, mapFilterPopTop, mapFilterPresetBusy, mapFilterPresetEnabled, mapFilterPresets,
      mapLeadAreaRange, mapLeadIndustryFilter, mapLeadOpenDateEnd, mapLeadOpenDateEndDraft, mapLeadOpenDateStart, mapLeadOpenDateStartDraft,
      mapLeadRegionDong, mapLeadRegionSigungu, mapLeadReminderOnly, mapLeadStageFilter, mapLeadTypeFilter,
      promptDialog, removeSelectedMapFilterPreset, resetLeadFilters, saveCurrentMapFilterPreset, selectedMapFilterPresetId, selectMapLeadRegionSigungu,
      setMapFilterPop, setMapFilterPopLeft, setMapFilterPopTop, setMapLeadAreaRange, setMapLeadIndustryFilter, setMapLeadOpenDateEnd,
      setMapLeadOpenDateEndDraft, setMapLeadOpenDateStart, setMapLeadOpenDateStartDraft, setMapLeadRegionDong, setMapLeadRegionSigungu,
      setMapLeadReminderOnly, setMapLeadStageFilter, setMapLeadTypeFilter, setShowClosedLeadsOnMap, setShowDismissedLeadsOnMap, setShowRejectedLeadsOnMap,
      showClosedLeadsOnMap, showDismissedLeadsOnMap, showRejectedLeadsOnMap
    }),
    [
      applyMapFilterPreset, leadFiltersActive, mapFilterPop, mapFilterPopLeft, mapFilterPopTop, mapFilterPresetBusy, mapFilterPresetEnabled, mapFilterPresets,
      mapLeadAreaRange, mapLeadIndustryFilter, mapLeadOpenDateEnd, mapLeadOpenDateEndDraft, mapLeadOpenDateStart, mapLeadOpenDateStartDraft,
      mapLeadRegionDong, mapLeadRegionSigungu, mapLeadReminderOnly, mapLeadStageFilter, mapLeadTypeFilter,
      promptDialog, removeSelectedMapFilterPreset, resetLeadFilters, saveCurrentMapFilterPreset, selectedMapFilterPresetId, selectMapLeadRegionSigungu,
      showClosedLeadsOnMap, showDismissedLeadsOnMap, showRejectedLeadsOnMap
    ]
  );
}
