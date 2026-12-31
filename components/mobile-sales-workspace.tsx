"use client";

import { leadRegionDong } from "@/domains/lead/map-filters";
import { ActivityMemo } from "@/components/mobile/sales/activity-memo";
import { LeadActivityHistory } from "@/components/mobile/sales/lead-detail-sheet";
import { MobileButton, MobileCardButton, MobileChip, mobileButtonClass } from "@/components/ui/mobile/mobile-button";
import { StoreInquiryList } from "./store-inquiry-list";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { kstToday } from "@/domains/shared/kst-date";
import { memoRecontactDate, nextRecontactDate, type RecontactRules } from "@/domains/lead/recontact-rule";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Bell, CalendarClock, CheckCircle2, ChevronRight, Crosshair, FileText, Loader2, MapPin, MessageCircle, PlusCircle, RefreshCw, Route, Search, Send, SlidersHorizontal, Target } from "lucide-react";
import { buildMobileSalesTaskGroups, type MobileSalesTaskKind } from "@/application/mobile-sales/today-tasks";
import { flushMobileSalesActionQueue, readMobileSalesActionQueue, writeMobileSalesActionQueue, type QueuedMobileSalesAction } from "@/application/mobile-sales/action-queue";
import { runBulkActions } from "@/application/mobile-sales/bulk-actions";
import type { KakaoMapMarker } from "@/components/kakao-address-map";
import { MobileStaffBottomNav } from "@/components/mobile-staff-bottom-nav";
import { StaffOrderAlerts } from "@/components/staff-order-alerts";
import { TabButton, tabButtonClass, tabSegmentGroupClass } from "@/components/ui/tab-button";
import { recontactBucket } from "@/domains/lead/follow-up-rule";
import { LeadMergeHistory } from "@/components/mobile/lead-merge-history";
import { PagedLeadSearch } from "@/components/mobile/paged-lead-search";
import { LeadMergeCandidates } from "@/components/mobile/lead-merge-candidates";
import { BottomSheet } from "@/components/ui/mobile/bottom-sheet";
import { LeadContactChannelsPanel } from "@/components/lead-contact-channels-panel";
import { LeadStageSelect } from "@/components/lead-stage-select";
import { MobileLocationReporter } from "@/components/mobile-location-reporter";
import { MobileQuoteBuilder } from "@/components/mobile-quote-builder";
import { MobileThemeShell } from "@/components/mobile-theme-shell";
import { buildContactMemo, distanceKm, extractReminderDate, getMobileLeadType, isContactedLead, type MobileLeadSort, type MobileLeadType } from "@/domains/lead/mobile-sales";
import { getDefaultVisitFollowUpDate, getVisitResultDisplayLabel, needsVisitFollowUp, STANDARD_VISIT_RESULTS, VISIT_RESULT_ACTION_TYPE, type StandardVisitResult } from "@/domains/lead/visit-results";
import { formatLeadBusinessHours } from "@/domains/lead/business-hours";
import type { PermitLeadActionItem, PermitLeadItem } from "@/lib/store";
import type { PermitLeadActionKind, PermitLeadActionResult } from "@/components/sales-route-map-workspace";
import { isLeadBusinessHoursDraftEnabled } from "@/lib/feature-modules";
import { createStructuredSaveSnapshot, resolveStructuredSaveAttempt, type StructuredSaveAttempt } from "@/lib/structured-record-idempotency";
import { enqueueOfflineRequest, listOfflineRequests, removeOfflineRequest, flushOfflineRequests, type OfflineQueueItem } from "@/lib/offline-queue";
import { prepareSalesPhoto, sendSalesPhoto, type QueuedSalesPhoto } from "@/application/mobile-sales/photo-record";
import { MobileMapSheet } from "@/components/mobile-map-sheet";
import { readStoredStoreAreaUnit } from "@/components/map/store-area-range-filter";
import { matchesStoreAreaFilter, type StoreAreaFilter, type StoreAreaUnit } from "@/domains/lead/store-area";
import { Button } from "@/components/ui/button";
import { CardButton } from "@/components/ui/card-button";
import { STANDARD_LEAD_INDUSTRIES } from "@/domains/lead/industry-classification";

const sigunguLabel = mobileSigunguLabel;
import { useLeadFavorites } from "@/components/use-lead-favorites";
import { haversineMeters } from "@/domains/route/distance";
import { SALES_VISIT_PLAN_MAX } from "@/domains/route/sales-visit-plan";
import { formatRouteDistance, planNearbyVisitRoute } from "@/domains/route/nearby-visit-route";
import { SAME_BUILDING_METERS, splitRoadPathByStops } from "@/domains/route/road-legs";
import { isFreshOpening, planTimeBudgetRoute, searchRadiusMeters, TIME_BUDGETS, TRAVEL_MODES, travelMinutes, type TimeBudget, type TravelMode } from "@/domains/route/time-budget-route";
import { startKakaoNavi } from "@/lib/navigation-links";
import { compareActiveLeads, getLeadWorkflowTab } from "@/domains/lead/workflow-tab";
import { fetchMobileLeads, MOBILE_LEAD_SCOPE_STORAGE_KEY, mobileLeadScopeParams, mobileSigunguLabel, readMobileLeadCache } from "@/components/mobile/mobile-lead-cache";
import { SalesActivityList } from "@/components/mobile/sales/sales-activity-list";
import { MAJU_COLORS, MAJU_STATUS_COLORS } from "@/lib/design/colors";

type RouteNearby = { leadId: string; name: string; address: string; distanceM: number; starred: boolean; lat: number; lng: number; openDate?: string | null };

type LeadResponse = { leads?: PermitLeadItem[]; message?: string; salesAreas?: string[] };
const LEAD_SCOPE_STORAGE_KEY = MOBILE_LEAD_SCOPE_STORAGE_KEY;
type LocationPoint = { latitude: number; longitude: number };
type ViewMode = "all" | MobileLeadType | "active" | "route" | "contacted" | "reminder" | MobileSalesTaskKind;
type SalesKpi = { actualContacts: number; actualConversions: number; actualQuotes: number; targetContacts: number; targetConversions: number; targetQuotes: number };
type RecentStructuredOffer = {
  items?: Array<{ item_name?: string; offered_price?: number | string; sample_provided?: boolean; sample_quantity?: number | string; valid_until?: string }>;
  memo?: string;
};

const collateralOptions = ["명함", "견적서", "단가표", "카탈로그", "샘플"] as const;
const COLLATERAL_STORAGE_KEY = "maju:mobile-sales:last-collateral:v1";
const MAP_EXPLORER_STORAGE_KEY = "maju:mobile-map:explorer:v1";
const KakaoAddressMap = dynamic(() => import("@/components/kakao-address-map").then((module) => module.KakaoAddressMap), {
  loading: () => <div className="mobile-muted grid h-[260px] place-items-center text-xs font-semibold">지도를 불러오는 중입니다.</div>,
  ssr: false
});

export function MobileSalesWorkspace({ showMergeHistory = false, canFixLocation = false, actorName, companyId = "", userId = "", canAccessSales = true, companyName, fieldRecordsEnabled = false, holdModulesEnabled = false, initialMode = "sales", kakaoMapAppKey, orderPushScope = "", page, structuredRecordsEnabled = false, recontactRulesEnabled = false, photoRequired = false }: { showMergeHistory?: boolean; canFixLocation?: boolean; actorName: string; companyId?: string; userId?: string; canAccessSales?: boolean; companyName: string; fieldRecordsEnabled?: boolean; holdModulesEnabled?: boolean; initialMode?: MobileLeadType | "route" | "reminder"; kakaoMapAppKey?: string; orderPushScope?: string; page?: "map" | "leads" | "history"; structuredRecordsEnabled?: boolean; recontactRulesEnabled?: boolean; photoRequired?: boolean }) {
  const [leads, setLeads] = useState<PermitLeadItem[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [dongFilter, setDongFilter] = useState("");
  const [query, setQuery] = useState("");
  // 12/26: 리드 화면은 [진행 중]으로 연다(가장 자주 볼 목록).
  const [view, setView] = useState<ViewMode>(page === "leads" && initialMode === "sales" ? "active" : initialMode);
  const [missingOnly, setMissingOnly] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mapExplorerRestored, setMapExplorerRestored] = useState(false);
  const [sort, setSort] = useState<MobileLeadSort>("sales");
  const [areaFilter, setAreaFilter] = useState<StoreAreaFilter>({});
  const [areaUnit, setAreaUnit] = useState<StoreAreaUnit>("pyeong");
  const [location, setLocation] = useState<LocationPoint | null>(null);
  const [recenterRequest, setRecenterRequest] = useState<{ lat: number; lng: number; seq: number }>();
  const [locationMessage, setLocationMessage] = useState("");
  const [selected, setSelected] = useState<PermitLeadItem | null>(null);
  const [mapSelectedId, setMapSelectedId] = useState<string>();
  // 12/27 현위치 방문 동선: 오늘 기록을 남긴 매장은 동선에서 빼고 다시 짠다(이 휴대폰·오늘만 기억).
  const [visitedRouteIds, setVisitedRouteIds] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    try { const saved = window.sessionStorage.getItem(visitRouteStorageKey()); if (saved) setVisitedRouteIds(new Set(JSON.parse(saved) as string[])); } catch { /* 저장소를 못 쓰면 이번 화면만 기억 */ }
  }, []);
  const markRouteVisited = useCallback((leadId: string) => {
    setVisitedRouteIds((current) => {
      const next = new Set(current); next.add(leadId);
      try { window.sessionStorage.setItem(visitRouteStorageKey(), JSON.stringify(Array.from(next))); } catch { /* 무시 */ }
      return next;
    });
  }, []);
  const [history, setHistory] = useState<PermitLeadActionItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [recentHistoryLoadError, setRecentHistoryLoadError] = useState("");
  const [result, setResult] = useState<StandardVisitResult>("부재");
  const [memo, setMemo] = useState("");
  const [reminderDate, setReminderDate] = useState("");
  const [recontactRules, setRecontactRules] = useState<RecontactRules>({});
  const [recontactRulesState, setRecontactRulesState] = useState<"loading" | "ready" | "error">("loading");
  const [manualRecontactDate, setManualRecontactDate] = useState(false);
  useEffect(() => { if (recontactRulesEnabled) void fetch("/api/company-recontact-rules").then(async response => {
    if (!response.ok) { setRecontactRulesState("error"); return; }
    setRecontactRules((await response.json() as { rules: RecontactRules }).rules);
    setRecontactRulesState("ready");
  }).catch(() => setRecontactRulesState("error")); }, [recontactRulesEnabled]);
  const [collateral, setCollateral] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [salesKpi, setSalesKpi] = useState<SalesKpi | null>(null);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [issuedQuoteUrl, setIssuedQuoteUrl] = useState("");
  const [convertedCustomerId, setConvertedCustomerId] = useState("");
  const [conversionFailed, setConversionFailed] = useState(false);
  const [businessHoursDraft, setBusinessHoursDraft] = useState("");
  const [businessHoursSaving, setBusinessHoursSaving] = useState(false);
  const [queuedActionCount, setQueuedActionCount] = useState(0);
  const [salesPhoto, setSalesPhoto] = useState<File | null>(null);
  const [queuedPhotoCount, setQueuedPhotoCount] = useState(0);
  const [sampleItem, setSampleItem] = useState("");
  const [sampleQuantity, setSampleQuantity] = useState("");
  const [salesPriceItem, setSalesPriceItem] = useState("");
  const [salesPrice, setSalesPrice] = useState("");
  const [salesPriceValidUntil, setSalesPriceValidUntil] = useState("");
  const [importantNote, setImportantNote] = useState("");
  const [recentStructuredOffer, setRecentStructuredOffer] = useState<RecentStructuredOffer | null>(null);
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkSelection, setBulkSelection] = useState<string[]>([]);
  const [bulkSaving, setBulkSaving] = useState(false);
  const { confirm, confirmDialog } = useConfirm();
  const [bulkMessage, setBulkMessage] = useState("");
  const structuredSaveAttemptRef = useRef<StructuredSaveAttempt | null>(null);
  const flushSalesPhotos = useCallback(async () => {
    if (!photoRequired || !companyId || !userId) return;
    try {
      const own = (item: OfflineQueueItem<QueuedSalesPhoto>) => item.payload.companyId === companyId && item.payload.userId === userId;
      const queued = await listOfflineRequests<QueuedSalesPhoto>("sales_photo", own);
      setQueuedPhotoCount(queued.length);
      if (!navigator.onLine) return;
      await flushOfflineRequests(queued, async item => {
        try { await sendSalesPhoto(item.payload, item.idempotencyKey); await removeOfflineRequest(item.idempotencyKey); return true; }
        catch { return false; }
      });
      const remaining = (await listOfflineRequests<QueuedSalesPhoto>("sales_photo", own)).length;
      setQueuedPhotoCount(remaining);
      if (queued.length > 0 && remaining === 0) setSaveMessage("사진과 영업 기록을 전송했습니다.");
    } catch { setSaveMessage("전송 대기 기록을 확인하지 못했습니다. 다시 시도해 주세요."); }
  }, [companyId, photoRequired, userId]);
  useEffect(() => {
    if (!photoRequired) return;
    void flushSalesPhotos(); window.addEventListener("online", flushSalesPhotos);
    return () => window.removeEventListener("online", flushSalesPhotos);
  }, [flushSalesPhotos, photoRequired]);
  const openLeadRequestRef = useRef(0);

  // 12/15 대표 "업종·지역구 필터가 안 된다": 휴대폰에는 지역·업종 고르는 칸이 없었다. 서버에서 그 지역·업종 전체를 받는다.
  const [scope, setScope] = useState<{ region: string; industry: string } | null>(null);
  const [regionOptions, setRegionOptions] = useState<string[]>([]);
  useEffect(() => {
    let saved: { region?: unknown; industry?: unknown } | null = null;
    try { saved = JSON.parse(window.localStorage.getItem(LEAD_SCOPE_STORAGE_KEY) || "null"); } catch { saved = null; }
    setScope({ region: typeof saved?.region === "string" ? saved.region : "", industry: typeof saved?.industry === "string" ? saved.industry : "" });
  }, []);
  useEffect(() => {
    if (!scope) return;
    try { window.localStorage.setItem(LEAD_SCOPE_STORAGE_KEY, JSON.stringify(scope)); } catch { /* 저장소가 막혀도 지금 고른 값은 그대로 쓴다. */ }
  }, [scope]);
  const loadLeads = useCallback(async () => {
    if (!scope) return;
    const params = mobileLeadScopeParams(scope);
    // 12/26: 받아 둔 목록(다른 탭·[오늘]에서 미리 받은 것)을 바로 보여 주고 뒤에서 새로 받아 바꾼다.
    const cached = readMobileLeadCache(params.toString());
    if (cached) {
      setLeads(cached.leads);
      if (!scope.region) setRegionOptions(cached.regionOptions);
      setLoadState("ready");
    } else {
      setLoadState("loading");
    }
    setError("");
    try {
      const fresh = await fetchMobileLeads(params);
      setLeads(fresh.leads);
      if (!scope.region) setRegionOptions(fresh.regionOptions);
      setLoadState("ready");
    } catch (loadError) {
      if (cached) return; // 받아 둔 목록이 있으면 그대로 두고 조용히 넘어간다.
      setError(loadError instanceof Error ? loadError.message : "리드를 불러오지 못했습니다.");
      setLoadState("error");
    }
  }, [scope]);
  const scopeFilters = scope ? <div className="grid grid-cols-2 gap-2" aria-label="지역·업종">
    <div className="min-w-0"><span aria-hidden="true" className="mb-1 block text-xs font-semibold text-slate-600">지역</span><select aria-label="지역" className="mobile-input min-h-11 w-full rounded-lg border px-2 text-base" onChange={(event) => setScope({ ...scope, region: event.target.value })} value={scope.region}>
      <option value="">지역 전체</option>
      {Array.from(new Set([...(scope.region ? [scope.region] : []), ...regionOptions])).map((value) => <option key={value} value={value}>{value}</option>)}
    </select></div>
    <div className="min-w-0"><span aria-hidden="true" className="mb-1 block text-xs font-semibold text-slate-600">업종</span><select aria-label="업종" className="mobile-input min-h-11 w-full rounded-lg border px-2 text-base" onChange={(event) => setScope({ ...scope, industry: event.target.value })} value={scope.industry}>
      <option value="">업종 전체</option>
      {STANDARD_LEAD_INDUSTRIES.map((value) => <option key={value} value={value}>{value}</option>)}
    </select></div>
  </div> : null;
  const scopeSummary = scope ? [scope.region || "지역 전체", scope.industry || "업종 전체"].join(" · ") : "";

  useEffect(() => {
    setAreaUnit(readStoredStoreAreaUnit());
  }, []);
  useEffect(() => {
    try {
      const saved = JSON.parse(window.sessionStorage.getItem(`${MAP_EXPLORER_STORAGE_KEY}:${page || "sales"}`) || "null") as { query?: unknown; view?: unknown } | null;
      if (typeof saved?.query === "string") setQuery(saved.query);
      if (typeof saved?.view === "string" && ["all", "new", "active", "sales", "route", "contacted", "reminder", "follow_up", "sms", "dm", "visit"].includes(saved.view)) setView(saved.view as ViewMode);
    } catch { /* 손상되거나 막힌 세션 저장소는 기본 탐색 상태로 복구합니다. */ }
    setMapExplorerRestored(true);
  }, []);
  useEffect(() => {
    if (!mapExplorerRestored) return;
    try { window.sessionStorage.setItem(`${MAP_EXPLORER_STORAGE_KEY}:${page || "sales"}`, JSON.stringify({ query, view })); } catch { /* 저장소가 막혀도 현재 탭 탐색은 유지합니다. */ }
  }, [mapExplorerRestored, query, view]);
  useEffect(() => {
    if (canAccessSales) void loadLeads();
    else { setLeads([]); setLoadState("ready"); }
  }, [canAccessSales, loadLeads]);
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(COLLATERAL_STORAGE_KEY) || "[]");
      if (Array.isArray(saved)) setCollateral(saved.filter((item): item is string => typeof item === "string" && (collateralOptions as readonly string[]).includes(item)));
    } catch { /* 저장값 손상은 기본 선택으로 복구합니다. */ }
  }, []);
  useEffect(() => {
    const flushQueuedActions = () => {
      const queued = readMobileSalesActionQueue(window.localStorage);
      setQueuedActionCount(queued.length);
      if (!queued.length || !navigator.onLine) return;
      void flushMobileSalesActionQueue(queued, async (item) => {
        try {
          const response = await fetch(`/api/leads/permits/${encodeURIComponent(item.leadId)}/action`, {
            body: JSON.stringify(item.payload), headers: { "Content-Type": "application/json" }, method: "POST"
          });
          return response.ok;
        } catch {
          return false;
        }
      }).then((remaining) => {
        writeMobileSalesActionQueue(window.localStorage, remaining);
        setQueuedActionCount(remaining.length);
        if (remaining.length < queued.length) void loadLeads();
      });
    };
    flushQueuedActions();
    window.addEventListener("online", flushQueuedActions);
    return () => window.removeEventListener("online", flushQueuedActions);
  }, [loadLeads]);
  useEffect(() => {
    void fetch("/api/sales-kpi", { cache: "no-store" })
      .then(async (response) => response.ok ? response.json() : null)
      .then((payload) => { if (payload?.kpi) setSalesKpi(payload.kpi); })
      .catch(() => undefined);
  }, []);

  const requestLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setLocationMessage("이 기기에서는 현재 위치를 사용할 수 없습니다.");
      return;
    }
    setLocationMessage("현재 위치를 확인하는 중입니다.");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocation({ latitude: position.coords.latitude, longitude: position.coords.longitude });
        // 12/27 대표 "현재 위치를 누르면 현재 위치로 안 가": 위치를 받을 때마다 지도를 그 자리로 옮긴다.
        setRecenterRequest({ lat: position.coords.latitude, lng: position.coords.longitude, seq: Date.now() });
        setLocationMessage("현재 위치 기준 가까운 순을 적용했습니다.");
        window.setTimeout(() => setLocationMessage((current) => current === "현재 위치 기준 가까운 순을 적용했습니다." ? "" : current), 2500);
        setSort("near");
      },
      () => setLocationMessage("위치 권한을 허용하면 가까운 리드를 찾을 수 있습니다."),
      { enableHighAccuracy: true, maximumAge: 60_000, timeout: 10_000 }
    );
  }, []);
  // 12/15: 지도 '가는 길'로 바로 열리면 위치부터 잡는다.
  useEffect(() => { if (initialMode === "route") requestLocation(); }, [initialMode, requestLocation]);
  // 12/15 대표 화면: '가는 길'이 비어 있었다 — 휴대폰에 내려받은 리드(점수 순 일부)만 0.5km 안에서 찾았기 때문.
  // 오늘 화면 '지금 근처'와 같은 서버 목록(전체 리드에서 1km, 최근 14일 제외, ★ 먼저)을 쓴다.
  const [routeNearby, setRouteNearby] = useState<RouteNearby[] | null>(null);
  // 12/27: 오늘 내 동선(직접 담은 곳·관리자가 보낸 영업 정류장 중 아직 안 간 곳)이 있으면 가는 길은 그 매장들로 짠다.
  const [routePlanned, setRoutePlanned] = useState<RouteNearby[]>([]);
  // 12/27 대표 "차인지 걸어서인지, 시간 대비 많이": 이동수단·쓸 시간(이 휴대폰에 기억).
  const [travelMode, setTravelMode] = useState<TravelMode>("walk");
  const [timeBudget, setTimeBudget] = useState<TimeBudget>(60);
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(ROUTE_PREFS_STORAGE_KEY) || "null") as { budget?: number; mode?: string } | null;
      if (saved?.mode === "walk" || saved?.mode === "car") setTravelMode(saved.mode);
      if (saved?.budget && (TIME_BUDGETS as readonly number[]).includes(saved.budget)) setTimeBudget(saved.budget as TimeBudget);
    } catch { /* 저장소를 못 쓰면 기본값 */ }
  }, []);
  const changeRoutePrefs = useCallback((next: { budget?: TimeBudget; mode?: TravelMode }) => {
    const mode = next.mode ?? travelMode, budget = next.budget ?? timeBudget;
    setTravelMode(mode); setTimeBudget(budget);
    try { window.localStorage.setItem(ROUTE_PREFS_STORAGE_KEY, JSON.stringify({ budget, mode })); } catch { /* 무시 */ }
  }, [timeBudget, travelMode]);
  const [doneToday, setDoneToday] = useState(0);
  const routeRadiusM = searchRadiusMeters(travelMode, timeBudget);
  useEffect(() => {
    if (view !== "route" || !location) return;
    let ignore = false;
    // 12/28: [가는 길] 후보도 고른 지역·업종 안에서만(목록과 같은 기준).
    const scoped = new URLSearchParams();
    if (scope?.region) scoped.append("region", scope.region);
    if (scope?.industry) scoped.append("industry", scope.industry);
    void fetch(`/api/mobile/driver-sales-stops?nearby=1&lat=${location.latitude.toFixed(6)}&lng=${location.longitude.toFixed(6)}&radiusM=${routeRadiusM}&limit=120${scoped.size ? `&${scoped}` : ""}`, { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((payload: { doneToday?: number; nearby?: RouteNearby[]; stops?: Array<{ address?: string; lat?: number; leadId?: string; lng?: number; name?: string; status?: string }> } | null) => {
        if (ignore) return;
        setRouteNearby(payload?.nearby ?? []);
        setDoneToday(payload?.doneToday ?? 0);
        setRoutePlanned((payload?.stops ?? []).flatMap((stop) => stop.status === "planned" && stop.leadId && typeof stop.lat === "number" && typeof stop.lng === "number"
          ? [{ address: stop.address || "", distanceM: Math.round(haversineMeters(location.latitude, location.longitude, stop.lat, stop.lng)), lat: stop.lat, leadId: stop.leadId, lng: stop.lng, name: stop.name || "영업 매장", starred: false }]
          : []));
      })
      .catch(() => { if (!ignore) { setRouteNearby([]); setRoutePlanned([]); } });
    return () => { ignore = true; };
  }, [view, location, routeRadiusM, scope?.region, scope?.industry]);

  const routeSource: "plan" | "nearby" = routePlanned.some((item) => !visitedRouteIds.has(item.leadId)) ? "plan" : "nearby";
  const routeCandidates = routeSource === "plan" ? routePlanned : routeNearby;
  // 담은 동선이 있으면 그 매장 전부를 가까운 순으로, 없으면 근처에서 "쓸 시간 안에 가장 많이" 고른다.
  const routePlan = useMemo<VisitRoutePlan | null>(() => {
    if (view !== "route" || !location || !routeCandidates) return null;
    const start = { lat: location.latitude, lng: location.longitude };
    if (routeSource === "plan") {
      const planned = planNearbyVisitRoute(start, routeCandidates.map((item) => ({ distanceM: item.distanceM, id: item.leadId, lat: item.lat, lng: item.lng, starred: item.starred })), visitedRouteIds, SALES_VISIT_PLAN_MAX);
      return { ...planned, totalMinutes: Math.round(travelMinutes(planned.totalMeters, travelMode) + planned.stops.length * TRAVEL_MODES[travelMode].dwellMinutes) };
    }
    return planTimeBudgetRoute(start, routeCandidates.map((item) => ({ id: item.leadId, lat: item.lat, lng: item.lng, openDate: item.openDate, starred: item.starred })), { budgetMinutes: timeBudget, mode: travelMode, visited: visitedRouteIds });
  }, [location, routeCandidates, routeSource, timeBudget, travelMode, view, visitedRouteIds]);
  const routeNearbyById = useMemo(() => new Map((routeCandidates ?? []).map((item) => [item.leadId, item])), [routeCandidates]);
  const routePath = useMemo(() => routePlan?.stops.length && location
    ? [{ lat: location.latitude, lng: location.longitude }, ...routePlan.stops.map((stop) => ({ lat: stop.lat, lng: stop.lng }))]
    : [], [location, routePlan]);
  // 12/27 대표 "직선 말고 진짜 길대로": 순서가 정해지면 서버(TMAP 보행자 길찾기)에 실제 걷는 길을 받아 그린다. 실패하면 직선 그대로.
  const routePathKey = `${travelMode}|${routePath.map((point) => `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`).join(";")}`;
  const [roadRoute, setRoadRoute] = useState<{ distanceM: number; durationSec: number; key: string; path: Array<{ lat: number; lng: number }> } | null>(null);
  useEffect(() => {
    if (routePath.length < 2) return;
    let ignore = false;
    const key = routePathKey;
    void fetch("/api/mobile/visit-route-path", { body: JSON.stringify({ mode: travelMode, points: routePath }), headers: { "Content-Type": "application/json" }, method: "POST" })
      .then((response) => response.ok ? response.json() : null)
      .then((payload: { distanceM?: number; durationSec?: number; path?: Array<{ lat: number; lng: number }> } | null) => {
        if (!ignore && payload?.path?.length) setRoadRoute({ distanceM: payload.distanceM ?? 0, durationSec: payload.durationSec ?? 0, key, path: payload.path });
      })
      .catch(() => undefined);
    return () => { ignore = true; };
    // routePathKey가 같으면 다시 부르지 않는다(지도 이동·다시 그리기마다 길찾기 비용이 들지 않게).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routePathKey]);
  const activeRoadRoute = roadRoute && roadRoute.key === routePathKey ? roadRoute : null;
  // 12/28: 실제 길이 오면 줄마다 그 길의 구간 거리·시간, 없으면 "직선 약"으로 어림임을 밝힌다.
  const roadLegs = useMemo(() => activeRoadRoute && routePlan
    ? splitRoadPathByStops(activeRoadRoute.path, routePlan.stops, activeRoadRoute) : null, [activeRoadRoute, routePlan]);
  const legLabel = useCallback((index: number, straightMeters: number) => {
    const road = roadLegs?.[index];
    const meters = road ? road.meters : straightMeters;
    if (meters < SAME_BUILDING_METERS) return "같은 건물";
    const minutes = road?.minutes || Math.max(1, Math.round(travelMinutes(straightMeters, travelMode)));
    return `${road ? "" : "직선 약 "}${formatRouteDistance(meters)} · ${TRAVEL_MODES[travelMode].label} ${minutes}분`;
  }, [roadLegs, travelMode]);
  // 12/27 대표 "기본은 브로셔·단가표를 넣고 와서 반응을 본다": 영업도 기사와 같은 [넣고 옴] 한 번(서버 기록) → 동선에서 빠지고 다시 짠다.
  const [dropBusyId, setDropBusyId] = useState("");
  const [dropMessage, setDropMessage] = useState("");
  const dropLead = useCallback(async (leadId: string) => {
    if (dropBusyId) return;
    setDropBusyId(leadId);
    setDropMessage("");
    try {
      const response = await fetch("/api/mobile/driver-sales-stops", { body: JSON.stringify({ latitude: location?.latitude, leadId, longitude: location?.longitude, outcome: "completed" }), headers: { "Content-Type": "application/json" }, method: "POST" });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) { setDropMessage(payload.message || "넣고 옴을 저장하지 못했습니다."); return; }
      markRouteVisited(leadId);
      setDoneToday((count) => count + 1);
      setDropMessage("넣고 옴을 저장했습니다. 다음 매장으로 동선을 다시 짰습니다.");
    } catch {
      setDropMessage("넣고 옴을 저장하지 못했습니다. 연결을 확인해 주세요.");
    } finally {
      setDropBusyId("");
    }
  }, [dropBusyId, location, markRouteVisited]);
  const mapRoutePath = activeRoadRoute?.path.length ? activeRoadRoute.path : routePath;

  // 12/26 대표: PC와 같은 탭(새 매장 · 진행 중 · 기존). ★ 여부가 탭을 가르므로 목록 앞 300곳의 ★를 먼저 읽는다.
  // 12/26: 지도에서도 ★·진행 중 매장을 마커로 구분하려고 지도 화면도 ★를 읽는다.
  const favorites = useLeadFavorites(page === "leads" || page === "map" || !page ? leads.slice(0, 300).map((lead) => lead.id) : []);
  const dongs = useMemo(() => Array.from(new Set(leads.map(lead => leadRegionDong(lead) || "동 미확인"))).sort(), [leads]);
  const selectedDong = dongs.includes(dongFilter) ? dongFilter : "";
  const visibleLeads = useMemo(() => {
    const taskIds = view === "follow_up" || view === "sms" || view === "dm" || view === "visit"
      ? new Set(buildMobileSalesTaskGroups(leads, leads.length).find((group) => group.kind === view)?.items.map((lead) => lead.id) || [])
      : null;
    const token = query.trim().toLowerCase();
    const filtered = leads.filter((lead) => {
      if (page === "leads" && missingOnly && Number.isFinite(lead.latitude) && Number.isFinite(lead.longitude)) return false;
      if (page === "leads" && selectedDong && (leadRegionDong(lead) || "동 미확인") !== selectedDong) return false;
      if (taskIds && !taskIds.has(lead.id)) return false;
      // 지도 화면은 신규/영업 레이어 그대로(진행 중 칩이 없다). 목록 화면만 PC와 같은 탭 규칙.
      if (page === "map") {
        if (view === "new" || view === "sales") if (getMobileLeadType(lead) !== view) return false;
      } else if (view === "new" || view === "sales" || view === "active") {
        const tab = getLeadWorkflowTab(lead, favorites.loadedFavoriteIds.has(lead.id));
        if (tab !== (view === "sales" ? "existing" : view)) return false;
      }
      if (view === "route" && (!lead.address || (distanceKm(location, lead) ?? Number.POSITIVE_INFINITY) > 0.5)) return false;
      if (view === "contacted" && !isContactedLead(lead.status)) return false;
      if (view === "reminder" && lead.status !== "재연락 예정") return false;
      if (!matchesStoreAreaFilter(lead.storeAreaSqm, areaFilter)) return false;
      if (!token) return true;
      return [lead.businessName, lead.address, lead.industryPrimary, lead.phone].some((value) => value?.toLowerCase().includes(token));
    });
    const closureCheck = (lead: PermitLeadItem) => (lead.status === "폐업 확인 필요" ? 1 : 0);
    return [...filtered].sort((a, b) => {
      // 12/26: 폐업 확인이 필요한 매장은 목록 아래로.
      if (closureCheck(a) !== closureCheck(b)) return closureCheck(a) - closureCheck(b);
      if (view === "active" && sort !== "near") {
        const order = compareActiveLeads({ followUpAt: a.followUpAt, starred: favorites.loadedFavoriteIds.has(a.id) }, { followUpAt: b.followUpAt, starred: favorites.loadedFavoriteIds.has(b.id) });
        if (order) return order;
      }
      if (sort === "near") {
        const aDistance = distanceKm(location, a) ?? Number.POSITIVE_INFINITY;
        const bDistance = distanceKm(location, b) ?? Number.POSITIVE_INFINITY;
        if (aDistance !== bDistance) return aDistance - bDistance;
      }
      return b.scoreTotal - a.scoreTotal;
    });
  }, [missingOnly, selectedDong, areaFilter, favorites.loadedFavoriteIds, leads, location, page, query, sort, view]);

  const taskGroups = useMemo(() => buildMobileSalesTaskGroups(leads), [leads]);

  const leadMarkers = useMemo<KakaoMapMarker[]>(() => view === "route" && routePlan ? routePlan.stops.flatMap((stop) => {
    const item = routeNearbyById.get(stop.id);
    return item ? [{
      address: item.address, id: item.leadId, label: String(stop.order), lat: stop.lat, lng: stop.lng,
      markerColor: item.starred ? MAJU_STATUS_COLORS.warning.solid : MAJU_COLORS.primary, name: item.name, starred: item.starred, tone: "lead" as const, x: 50, y: 50
    }] : [];
  }) : visibleLeads.slice(0, 100).map((lead, index) => {
    // 12/26 Stitch 점검: 새 매장 = 보라 마름모, 기존 = 청록 원, 진행 중 = 주황 원, ★ = 오른쪽 위 별 배지.
    const starred = favorites.loadedFavoriteIds.has(lead.id);
    const active = getLeadWorkflowTab(lead, starred) === "active";
    const type = getMobileLeadType(lead);
    return {
      address: lead.address || lead.jurisdiction || lead.businessName,
      id: lead.id,
      label: active ? "진행 중" : type === "new" ? "신규" : "영업",
      leadType: active ? "sales" as const : type,
      lat: lead.latitude,
      lng: lead.longitude,
      markerColor: active ? MAJU_STATUS_COLORS.warning.solid : type === "new" ? "#7c3aed" : "#0f766e",
      name: lead.businessName,
      starred,
      tone: "lead" as const,
      x: 20 + (index % 8) * 9,
      y: 25 + (index % 6) * 9
    };
  }), [favorites.loadedFavoriteIds, visibleLeads, view, routePlan, routeNearbyById]);
  // 내 위치를 지도에 함께 찍어, 지도가 내 주변으로 맞춰지게 한다.
  const markers = useMemo<KakaoMapMarker[]>(() => location
    ? [...leadMarkers, { address: "", id: "me", label: "나", lat: location.latitude, lng: location.longitude, name: "내 위치", tone: "vehicle" as const, vehicleIcon: "person" as const, x: 50, y: 50 }]
    : leadMarkers, [leadMarkers, location]);

  const openLead = useCallback(async (lead: PermitLeadItem): Promise<boolean> => {
    const requestId = ++openLeadRequestRef.current;
    setSelected(lead);
    setSaveMessage("");
    setHistory([]);
    setHistoryLoading(true);
    setRecentHistoryLoadError("");
    setQuoteOpen(false);
    setIssuedQuoteUrl("");
    setConvertedCustomerId("");
    setConversionFailed(false);
    setBusinessHoursDraft("");
    setMemo("");
    setSalesPhoto(null);
    setReminderDate("");
    setManualRecontactDate(false);
    setSampleItem("");
    setSampleQuantity("");
    setSalesPriceItem("");
    setSalesPrice("");
    setSalesPriceValidUntil("");
    setImportantNote("");
    setRecentStructuredOffer(null);
    structuredSaveAttemptRef.current = null;
    try {
      const [historyResponse, structuredResponse] = await Promise.all([
        fetch(`/api/leads/permits/${encodeURIComponent(lead.id)}/actions?limit=20`, { cache: "no-store" }),
        structuredRecordsEnabled
          ? fetch(`/api/customer/structured-field-records?kind=lead_sales_offer&leadId=${encodeURIComponent(lead.id)}`, { cache: "no-store" }).catch(() => null)
          : Promise.resolve(null)
      ]);
      const payload = (await historyResponse.json().catch(() => null)) as { actions?: PermitLeadActionItem[] } | null;
      if (requestId !== openLeadRequestRef.current) return false;
      if (historyResponse.ok) setHistory(payload?.actions || []);
      const structuredPayload = structuredResponse?.ok ? await structuredResponse.json().catch(() => null) : null;
      if (requestId !== openLeadRequestRef.current) return false;
      setRecentStructuredOffer((structuredPayload?.record as RecentStructuredOffer | null) || null);
      const loaded = historyResponse.ok && (!structuredRecordsEnabled || Boolean(structuredResponse?.ok));
      if (!loaded) setRecentHistoryLoadError("최근 기록을 불러오지 못했습니다. 새 기록은 계속 작성할 수 있습니다.");
      return loaded;
    } catch {
      if (requestId === openLeadRequestRef.current) setRecentHistoryLoadError("최근 기록을 불러오지 못했습니다. 새 기록은 계속 작성할 수 있습니다.");
      return false;
    } finally {
      if (requestId === openLeadRequestRef.current) setHistoryLoading(false);
    }
  }, [structuredRecordsEnabled]);

  async function saveBusinessHours() {
    if (!selected || !businessHoursDraft.trim()) return;
    setBusinessHoursSaving(true); setSaveMessage("");
    try {
      const response = await fetch(`/api/leads/permits/${encodeURIComponent(selected.id)}/business-hours`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ quickInput: businessHoursDraft }) });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.message || "영업시간을 저장하지 못했습니다.");
      const updated = { ...selected, businessHourIntervals: payload.intervals || [] };
      setSelected(updated); setLeads((items) => items.map((item) => item.id === updated.id ? updated : item));
      setSaveMessage("영업시간을 저장했습니다.");
    } catch (error) { setSaveMessage(error instanceof Error ? error.message : "영업시간을 저장하지 못했습니다."); }
    finally { setBusinessHoursSaving(false); }
  }

  async function convertSelectedLead() {
    if (!selected) return;
    const previewResponse = await fetch(`/api/leads/permits/${encodeURIComponent(selected.id)}/convert?checkPlace=1`, { cache: "no-store" });
    const preview = previewResponse.ok ? await previewResponse.json().catch(() => null) : null;
    if (!preview) throw new Error("거래처 확인 실패 — 연결을 다시 시도해 주세요.");
    if (preview.otherPlace && !(await confirm({
      title: "같은 사업자번호의 다른 거래처가 있습니다",
      body: "상호나 주소가 다른 곳에 연결될 수 있습니다. 거래처 연결을 계속할까요?",
      confirmLabel: "계속하기",
      cancelLabel: "연결 취소"
    }))) return false;
    const response = await fetch(`/api/leads/permits/${encodeURIComponent(selected.id)}/convert`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assignedStaffMemberId: preview?.recommendation?.assignedStaffMemberId, deliveryTerritoryId: preview?.recommendation?.territoryId })
    });
    const payload = await response.json().catch(() => null) as { customerId?: string; message?: string } | null;
    if (!response.ok || !payload?.customerId) throw new Error(payload?.message || "거래처 연결 실패 — 다시 시도해 주세요.");
    setConvertedCustomerId(payload.customerId); setConversionFailed(false);
    return true;
  }

  const saveLeadAction = useCallback(async (
    lead: PermitLeadItem,
    actionType: PermitLeadActionKind,
    actionResult?: string,
    actionMemo?: string,
    followUpAt?: string
  ): Promise<PermitLeadActionResult> => {
    try {
      const response = await fetch(`/api/leads/permits/${encodeURIComponent(lead.id)}/action`, {
        body: JSON.stringify({ actionType, followUpAt, memo: actionMemo, result: actionResult }),
        headers: { "Content-Type": "application/json" },
        method: "POST"
      });
      const payload = (await response.json().catch(() => null)) as {
        action?: PermitLeadActionItem;
        lead?: PermitLeadItem;
        message?: string;
        status?: string;
      } | null;
      if (!response.ok) return { message: payload?.message || "연락 기록을 저장하지 못했습니다.", ok: false };
      const updated = payload?.lead || { ...lead, status: payload?.status || lead.status };
      setLeads((items) => items.map((item) => item.id === lead.id ? updated : item));
      setSelected((current) => current?.id === lead.id ? updated : current);
      if (payload?.action) setHistory((items) => [payload.action!, ...items]);
      setSaveMessage(`${actionResult || "연락"} 기록을 남겼습니다. 결과를 선택해 이어서 기록하세요.`);
      return { ok: true };
    } catch (actionError) {
      return { message: actionError instanceof Error ? actionError.message : "연락 기록을 저장하지 못했습니다.", ok: false };
    }
  }, []);

  async function saveContact(quoteUrl = issuedQuoteUrl, resultOverride?: StandardVisitResult) {
    if (!selected || !memo.trim()) {
      setSaveMessage("컨택 메모를 입력해야 저장할 수 있습니다.");
      return;
    }
    if (photoRequired && !salesPhoto) { setSaveMessage("사진 1장을 찍어 주세요."); return; }
    if (photoRequired && (!companyId || !userId)) { setSaveMessage("사진 기록은 직원 계정으로 다시 로그인한 뒤 저장해 주세요."); return; }
    const contactResult = resultOverride || result;
    const followUpDate = recontactRulesEnabled && !manualRecontactDate
      ? nextRecontactDate(kstToday(), recontactRules[contactResult]) || "" : reminderDate;
    if (!recontactRulesEnabled && needsVisitFollowUp(contactResult) && !followUpDate) {
      setSaveMessage("후속 날짜를 선택해 주세요.");
      return;
    }
    setSaving(true);
    setSaveMessage("");
    const actionType = VISIT_RESULT_ACTION_TYPE[contactResult];
    const detailLines = [
      sampleItem.trim() ? `[샘플 제공] ${sampleItem.trim()} · ${sampleQuantity.trim() || "수량 확인"}` : "",
      salesPriceItem.trim() ? `[영업 단가] ${salesPriceItem.trim()} · ${salesPrice.trim() || "단가 확인"}${salesPriceValidUntil ? ` · ${salesPriceValidUntil}까지` : ""}` : "",
      importantNote.trim() ? `[중요 특이사항] ${importantNote.trim()}` : ""
    ].filter(Boolean);
    const detailedMemo = [memo.trim(), ...detailLines, quoteUrl ? `[고객용 견적: ${quoteUrl}]` : ""].filter(Boolean).join("\n");
    const actionPayload = { actionType, collateralTypes: collateral, followUpAt: (!recontactRulesEnabled || manualRecontactDate) ? followUpDate || undefined : undefined, memo: buildContactMemo({ collateral, memo: detailedMemo, reminderDate: memoRecontactDate(recontactRulesEnabled, manualRecontactDate, followUpDate) }), result: contactResult };
    const structuredItems = [
      sampleItem.trim() ? { itemName: sampleItem.trim(), sampleProvided: true, sampleQuantity: toNumericString(sampleQuantity) || undefined } : null,
      salesPriceItem.trim() ? { itemName: salesPriceItem.trim(), offeredPrice: toNumericString(salesPrice) || undefined, currencyCode: "KRW", validUntil: salesPriceValidUntil || undefined } : null
    ].filter(Boolean);
    const usesStructuredOffer = structuredRecordsEnabled && structuredItems.length > 0;
    if (photoRequired && salesPhoto) {
      try {
        const pending = await listOfflineRequests<QueuedSalesPhoto>("sales_photo", item => item.payload.companyId === companyId && item.payload.userId === userId && item.payload.leadId === selected.id);
        if (pending.length) { setSaveMessage("이 매장 기록이 전송 대기 중입니다. 다시 보내기를 눌러 주세요."); return; }
        const ready = await prepareSalesPhoto(salesPhoto);
        const idempotencyKey = crypto.randomUUID();
        const payload: QueuedSalesPhoto = { companyId, userId, leadId: selected.id, photo: ready, memo: actionPayload.memo,
          action: actionPayload, items: structuredItems };
        await enqueueOfflineRequest({ createdAt: new Date().toISOString(), id: idempotencyKey, idempotencyKey, kind: "sales_photo", payload });
        setQueuedPhotoCount(count => count + 1);
        setSalesPhoto(null);
        if (!navigator.onLine) { setSaveMessage("전송 대기 1건. 연결되면 자동으로 다시 보냅니다."); return; }
        try {
          await sendSalesPhoto(payload, idempotencyKey);
          await removeOfflineRequest(idempotencyKey);
          setQueuedPhotoCount(count => Math.max(0, count - 1));
          setMemo(""); setReminderDate("");
          await openLead(selected);
          setSaveMessage("사진과 영업 기록을 저장했습니다.");
        } catch { setSaveMessage("사진과 기록을 전송 대기로 보관했습니다. 다시 보내기를 눌러 주세요."); }
      } catch (error) { setSaveMessage(error instanceof Error ? error.message : "사진 기록을 보관하지 못했습니다. 다시 시도해 주세요."); }
      finally { setSaving(false); }
      return;
    }
    const structuredSnapshot = usesStructuredOffer
      ? createStructuredSaveSnapshot({ action: actionPayload, items: structuredItems, leadId: selected.id, memo: actionPayload.memo })
      : "";
    if (usesStructuredOffer) {
      structuredSaveAttemptRef.current = resolveStructuredSaveAttempt(structuredSaveAttemptRef.current, structuredSnapshot);
    }
    try {
      const response = await fetch(usesStructuredOffer ? "/api/customer/structured-field-records" : `/api/leads/permits/${encodeURIComponent(selected.id)}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(usesStructuredOffer ? {
          kind: "lead_sales_offer",
          leadId: selected.id,
          memo: actionPayload.memo,
          idempotencyKey: structuredSaveAttemptRef.current?.key,
          action: actionPayload,
          items: structuredItems
        } : actionPayload)
      });
      const payload = (await response.json().catch(() => null)) as { action?: PermitLeadActionItem; message?: string; status?: string } | null;
      if (!response.ok) throw new Error(payload?.message || "컨택 기록을 저장하지 못했습니다.");
      if (payload?.action) setHistory((current) => [payload.action!, ...current]);
      setLeads((current) => current.map((lead) => lead.id === selected.id ? { ...lead, status: payload?.status || lead.status } : lead));
      setSelected((current) => current ? { ...current, status: payload?.status || current.status } : current);
      try { window.localStorage.setItem(COLLATERAL_STORAGE_KEY, JSON.stringify(collateral)); } catch { /* 브라우저 저장 실패는 기록 저장을 막지 않습니다. */ }
      structuredSaveAttemptRef.current = null;
      let recentRecordsLoaded = true;
      if (usesStructuredOffer) {
        recentRecordsLoaded = await openLead(selected);
        void loadLeads();
      } else {
        setMemo(""); setReminderDate(""); setSampleItem(""); setSampleQuantity(""); setSalesPriceItem(""); setSalesPrice(""); setSalesPriceValidUntil(""); setImportantNote("");
      }
      if (view === "route") markRouteVisited(selected.id);
      if (contactResult === "거래 시작") {
        if (!await convertSelectedLead()) {
          setSaveMessage("거래 시작 기록은 저장했고 거래처 연결은 취소했습니다.");
          return;
        }
        setSaveMessage("거래 시작을 기록하고 거래처·배송지로 연결했습니다. 주소와 배송 설정을 확인하세요.");
      } else {
        const savedMessage = quoteUrl ? "견적 링크와 컨택 기록이 함께 저장되었습니다." : "방문 기록과 후속 일정이 저장되었습니다.";
        setSaveMessage(recentRecordsLoaded ? savedMessage : `${savedMessage} 최근 기록을 다시 불러오지 못했습니다. 다시 열어 확인해 주세요.`);
      }
    } catch (saveError) {
      if (saveError instanceof TypeError && !usesStructuredOffer) {
        const queued: QueuedMobileSalesAction = { createdAt: new Date().toISOString(), id: crypto.randomUUID(), leadId: selected.id, payload: actionPayload };
        const items = [...readMobileSalesActionQueue(window.localStorage), queued];
        writeMobileSalesActionQueue(window.localStorage, items);
        setQueuedActionCount(items.length);
        setLeads((current) => current.map((lead) => lead.id === selected.id ? { ...lead, status: followUpDate ? "재연락 예정" : "연락 완료" } : lead));
        setSelected((current) => current ? { ...current, status: followUpDate ? "재연락 예정" : "연락 완료" } : current);
        try { window.localStorage.setItem(COLLATERAL_STORAGE_KEY, JSON.stringify(collateral)); } catch { /* 오프라인 큐 저장은 계속 진행합니다. */ }
        setMemo(""); setReminderDate(""); setSampleItem(""); setSampleQuantity(""); setSalesPriceItem(""); setSalesPrice(""); setSalesPriceValidUntil(""); setImportantNote("");
        setSaveMessage("통신이 불안정해 기기에 저장했습니다. 연결되면 자동으로 다시 전송합니다.");
        return;
      }
      if (contactResult === "거래 시작") setConversionFailed(true);
      setSaveMessage(saveError instanceof Error ? saveError.message : "컨택 기록을 저장하지 못했습니다.");
    } finally { setSaving(false); }
  }

  const contactedCount = leads.filter((lead) => isContactedLead(lead.status)).length;
  const quoteCount = leads.filter((lead) => ["견적 요청", "견적 발송"].includes(lead.status)).length;
  const reminderCount = leads.filter((lead) => lead.status === "재연락 예정").length;
  const today = kstToday();
  const dueToday = page === "leads" && loadState === "ready"
    ? leads.filter(lead => lead.status === "재연락 예정" && recontactBucket(lead.followUpAt, today) === "today").length
    : null;

  // 12/27 대표: 고른 매장을 오늘 내 동선에 담는다(지우지 않고 뒤에 붙임). 순서는 [지도 · 가는 길]이 내 위치에서 다시 짠다.
  async function addSelectedToVisitPlan() {
    if (!bulkSelection.length || bulkSaving) return;
    setBulkSaving(true);
    setBulkMessage("");
    try {
      const response = await fetch("/api/mobile/driver-sales-stops", { body: JSON.stringify({ latitude: location?.latitude, leadIds: bulkSelection, longitude: location?.longitude }), headers: { "Content-Type": "application/json" }, method: "PUT" });
      const payload = await response.json().catch(() => ({})) as { alreadyPlanned?: number; count?: number; message?: string };
      if (!response.ok) { setBulkMessage(payload.message || "동선에 담지 못했습니다."); return; }
      setBulkMessage(`${payload.count ?? 0}곳을 오늘 동선에 담았습니다${payload.alreadyPlanned ? ` (이미 있던 ${payload.alreadyPlanned}곳 제외)` : ""}. [지도 · 가는 길]에서 순서대로 보세요.`);
      setBulkMode(false);
      setBulkSelection([]);
    } catch {
      setBulkMessage("동선에 담지 못했습니다. 연결을 확인해 주세요.");
    } finally {
      setBulkSaving(false);
    }
  }

  async function updateSelectedLeads(actionType: "hold" | "exclude", result: "보류" | "제외") {
    const targets = leads.filter((lead) => bulkSelection.includes(lead.id));
    if (!targets.length || bulkSaving) return;
    if (actionType === "exclude" && !(await confirm({ body: `${targets.length}개 리드를 제외 상태로 변경할까요?`, confirmLabel: "제외" }))) return;
    setBulkSaving(true);
    setBulkMessage("");
    const outcomes = await runBulkActions(targets, async (lead) => {
      const response = await fetch(`/api/leads/permits/${encodeURIComponent(lead.id)}/action`, {
        body: JSON.stringify({ actionType, memo: "모바일 목록 일괄 변경", result }),
        headers: { "Content-Type": "application/json" },
        method: "POST"
      });
      const payload = await response.json().catch(() => null) as { lead?: PermitLeadItem; message?: string; status?: string } | null;
      if (!response.ok) throw new Error(payload?.message || `${lead.businessName} 상태를 변경하지 못했습니다.`);
      return payload?.lead || { ...lead, status: payload?.status || result };
    }, 4);
    const failedIds = outcomes.filter((outcome) => !outcome.ok).map((outcome) => outcome.item.id);
    const updatedById = new Map(outcomes.filter((outcome) => outcome.ok).map((outcome) => [outcome.item.id, outcome.result]));
    setLeads((items) => items.map((item) => updatedById.get(item.id) || item));
    setBulkSaving(false);
    setBulkSelection(failedIds);
    setBulkMessage(failedIds.length ? `${targets.length - failedIds.length}개 변경 · 실패 ${failedIds.length}개 선택 유지` : `${targets.length}개를 ${result} 상태로 변경했습니다.`);
    if (!failedIds.length) setBulkMode(false);
  }

  return (
    <main className={page ? "text-slate-950" : "min-h-screen bg-slate-100 text-slate-950"}>
      <MobileThemeShell>
        <section className={page ? "mx-auto w-full max-w-[480px]" : "mobile-app-frame mx-auto flex min-h-screen w-full max-w-[480px] flex-col shadow-[0_20px_80px_rgba(0,0,0,0.24)]"}>
          {!page ? <header className="mobile-card sticky top-0 z-20 border-b px-4 py-3">
            {/* 12/15 D-M5 기사·영업 휴대폰 고정값: 제목 1줄 + 업무 전환 4칸(같은 높이 44px·같은 모서리). "배송 화면" 링크는 "배송" 칸과 같아 뺌. */}
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0"><h1 className="text-lg font-bold leading-6">영업</h1><p className="mobile-muted truncate text-xs font-semibold">{actorName} · {companyName} · <span className="text-emerald-700">근무 중</span></p></div>
            </div>
            <nav className={`mt-3 grid grid-cols-5 ${tabSegmentGroupClass}`} aria-label="업무 모드">
              <Link className="grid min-h-11 place-items-center rounded-md text-sm font-semibold text-slate-600" href="/mobile/today">배송</Link>
              {([["new", "새 매장"], ["active", "진행 중"], ["sales", "기존"], ["route", "가는 길"]] as const).map(([id, label]) => <TabButton className="min-h-11" key={id} onClick={() => { setView(id); if (id === "route") { requestLocation(); document.getElementById("lead-map")?.scrollIntoView({ behavior: "smooth" }); } }} role="button" selected={view === id} variant="segment">{label}</TabButton>)}
            </nav>
          </header> : null}

          <div className="flex flex-1 flex-col gap-3 px-3 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-3">
            {orderPushScope ? <StaffOrderAlerts scope={orderPushScope} /> : null}
            {page === undefined ? <MobileLocationReporter autoStart /> : null}
            {!page ? <StoreInquiryList /> : null}
            {/* 12/26: 위쪽 "현장 기록" 큰 버튼은 아래 가운데 카메라 버튼과 같아 뺐다(예전 화면만 남김). */}
            {fieldRecordsEnabled && !page ? <Link className="mobile-secondary-action order-0 grid min-h-11 place-items-center rounded-lg border text-sm font-bold" href="/mobile/field">현장 기록(사진·위치 남기기)</Link> : null}
            {!page ? <section className="mobile-card order-1 rounded-lg border p-3" aria-label="오늘 할 일">
              <div className="flex items-center justify-between gap-3"><div><p className="text-sm font-semibold">오늘 할 일</p><p className="mobile-muted text-xs">카드를 누르면 바로 실행할 매장만 모아봅니다.</p></div>{queuedActionCount ? <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700">전송 대기 {queuedActionCount}</span> : null}</div>
              {photoRequired && queuedPhotoCount > 0 ? <div className="mt-2 flex items-center justify-between gap-2"><span className="text-sm text-amber-800">사진 기록 전송 대기 {queuedPhotoCount}건</span><MobileButton onClick={() => void flushSalesPhotos()} size="sm" type="button" variant="secondary">다시 보내기</MobileButton></div> : null}
              <div className="mt-3 grid grid-cols-2 gap-2">
                {taskGroups.map((group) => <TaskCard count={group.count} key={group.kind} kind={group.kind} onClick={() => { setView(group.kind); document.getElementById("lead-list")?.scrollIntoView({ behavior: "smooth" }); }} />)}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Button className="mobile-secondary-action text-xs" size="touch" variant="outline" onClick={() => { setView("visit"); document.getElementById("lead-map")?.scrollIntoView({ behavior: "smooth" }); }} type="button"><Route className="h-4 w-4" />방문 동선</Button>
                <Link className="mobile-secondary-action inline-flex min-h-11 items-center justify-center gap-1 rounded-lg border text-xs font-semibold" href="/mobile/register"><PlusCircle className="h-4 w-4" />매장 직접 등록</Link>
              </div>
            </section> : null}
            {!page ? <section className="mobile-card order-2 rounded-lg border p-3" aria-label="영업 KPI 현황">
              <div className="flex items-center justify-between"><div><p className="text-sm font-semibold">이번 달 영업 KPI</p><p className="mobile-muted mt-0.5 text-xs">회사 설정 목표 대비 내 영업 실적</p></div><Target className="h-5 w-5 text-teal-700" /></div>
              <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                <Kpi value={salesKpi?.actualContacts ?? contactedCount} target={salesKpi?.targetContacts} label="컨택" />{holdModulesEnabled ? <Kpi value={salesKpi?.actualQuotes ?? quoteCount} target={salesKpi?.targetQuotes} label="견적" /> : null}<Kpi value={salesKpi?.actualConversions || 0} target={salesKpi?.targetConversions} label="전환" /><Kpi value={reminderCount} label="리마인드" />
              </div>
            </section> : null}

            {page === "map" ? <section aria-label="내 주변 영업 지도" className="relative -mx-3 -mt-3 overflow-hidden" id="lead-map">
              {/* 12/26 Stitch 점검(카카오 T 참고): 제목·필터를 걷어 내고 지도를 화면 가득 — 필터는 아래 시트 [필터] 안. */}
              <KakaoAddressMap appKey={kakaoMapAppKey} focusedMarkerId={mapSelectedId ?? selected?.id} mapClassName="h-[calc(100dvh-5rem)] w-full" markers={markers} onMarkerClick={(marker) => setMapSelectedId(marker.id)} recenterRequest={recenterRequest} routePath={mapRoutePath} showList={false} />
              {locationMessage ? <p className="mobile-card absolute inset-x-3 top-[calc(0.75rem+env(safe-area-inset-top))] z-10 rounded-lg border px-3 py-2 text-xs font-semibold shadow-md">{locationMessage}</p> : null}
            </section> : null}
            {!page ? <section className="mobile-card order-3 overflow-hidden rounded-lg border" id="lead-map">
              <div className="flex items-center justify-between border-b border-[var(--mobile-border)] px-3 py-2.5"><div><p className="text-sm font-semibold">내 주변 영업 지도</p><p className="mobile-muted text-xs">보라색 새 매장 · 청록색 기존 매장</p></div><Button className="mobile-secondary-action min-h-10 text-xs" size="touch" variant="outline" onClick={requestLocation} type="button"><Crosshair className="h-4 w-4" />내 위치</Button></div>
              {scopeFilters ? <div className="border-b border-[var(--mobile-border)] px-3 py-2">{scopeFilters}</div> : null}
              <KakaoAddressMap appKey={kakaoMapAppKey} focusedMarkerId={mapSelectedId ?? selected?.id} mapClassName="h-[clamp(360px,calc(100dvh-14rem),620px)] w-full" markers={markers} onMarkerClick={(marker) => setMapSelectedId(marker.id)} showList={false} />
              {locationMessage ? <p className="mobile-muted px-3 py-2 text-xs font-semibold">{locationMessage}</p> : null}
            </section> : null}
            {page === "map" ? <MobileMapSheet onLocate={requestLocation} scopeFilters={scopeFilters} scopeSummary={scopeSummary} areaFilter={areaFilter} areaUnit={areaUnit} filter={view === "new" || view === "reminder" || view === "route" ? view : "sales"} routeNext={view === "route" ? routeNextInfo(routePlan, routeNearbyById, Boolean(location), () => requestLocation(), routeSource, activeRoadRoute, { budget: timeBudget, doneToday, message: dropMessage, mode: travelMode }) : undefined} routeOptions={view === "route" ? { budget: timeBudget, mode: travelMode, onChange: changeRoutePrefs, planned: routeSource === "plan" } : undefined} items={view === "route" && routePlan ? routePlan.stops.flatMap((stop, stopIndex) => { const item = routeNearbyById.get(stop.id); return item ? [{ actionBusy: dropBusyId === item.leadId, actionLabel: "넣고 옴", address: `${legLabel(stopIndex, stop.fromPrevMeters)} · ${item.address}`, id: item.leadId, kind: "sales" as const, name: `${stop.order}. ${item.starred ? "★ " : ""}${isFreshOpening(item.openDate, new Date()) ? "[개업] " : ""}${item.name}`, onAction: () => void dropLead(item.leadId) }] : []; }) : visibleLeads.map(lead => ({ address: lead.address, id: lead.id, kind: lead.status === "재연락 예정" ? "reminder" : getMobileLeadType(lead), name: lead.businessName, storeAreaSqm: lead.storeAreaSqm }))} knownAreaCount={leads.filter((lead) => matchesStoreAreaFilter(lead.storeAreaSqm, { minSqm: 0.01 })).length} onAreaFilterChange={setAreaFilter} onAreaUnitChange={setAreaUnit} onFilterChange={(value) => { setView(value); if (value === "route") requestLocation(); }} onOpen={(id) => { const lead = leads.find(item => item.id === id); if (lead) void openLead(lead); else setMapSelectedId(id); }} onSortChange={(value) => value === "near" ? requestLocation() : setSort("sales")} selectedId={mapSelectedId} sort={sort} /> : null}

            {(!page || page === "leads") ? <section className="mobile-card order-4 rounded-lg border p-3" id="lead-list">
              {page === "leads" && <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-sm font-bold">오늘 연락 {dueToday === null ? "—" : `${dueToday}곳`}</p>
                <div className={tabSegmentGroupClass} role="group" aria-label="리드 보기">
                  <TabButton variant="segment" selected type="button" onClick={() => document.getElementById("lead-list")?.scrollIntoView()}>목록</TabButton>
                  <Link className={tabButtonClass({ variant: "segment" })} href={view === "new" ? "/mobile/map?tab=new" : view === "reminder" ? "/mobile/map?tab=reminder" : "/mobile/map"}>지도</Link>
                </div>
              </div>}
              <div className="flex items-center gap-2"><div className="relative min-w-0 flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" /><input aria-label="리드 검색" className="mobile-input min-h-10 w-full rounded-lg border py-2 pl-9 pr-3 text-sm max-sm:min-h-11 max-sm:text-[15px]" onChange={(event) => setQuery(event.target.value)} placeholder="상호·주소·업종 검색" value={query} /></div>{bulkMode ? <MobileButton className="shrink-0 text-xs" aria-pressed size="sm" onClick={() => { setBulkMode(false); setBulkSelection([]); setBulkMessage(""); }} type="button">선택 취소</MobileButton> : null}
                <MobileButton aria-expanded={filtersOpen} aria-label="정렬·지역·업종 필터" className="shrink-0 gap-1 px-2 text-xs max-sm:text-[13px]" size="sm" variant={filtersOpen || missingOnly || scope?.region || scope?.industry || sort === "near" ? "primary" : "secondary"} onClick={() => setFiltersOpen((open) => !open)} type="button"><SlidersHorizontal aria-hidden="true" className="h-4 w-4" />필터</MobileButton></div>
              {page === "leads" && <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <MobileButton type="button" size="sm" variant={missingOnly ? "primary" : "secondary"} aria-pressed={missingOnly} onClick={() => setMissingOnly(!missingOnly)}>
                  좌표 없음{missingOnly && loadState === "ready" ? ` · ${visibleLeads.length}곳` : ""}
                </MobileButton>
                {scope && <PagedLeadSearch key={JSON.stringify([companyId, scope.region, scope.industry])} scope={scope} initialQuery={query} onOpen={openLead} />}
                {loadState === "ready" && <LeadMergeCandidates leads={visibleLeads} onOpen={openLead} />}
                {showMergeHistory && <LeadMergeHistory key={companyId} />}
                {canFixLocation && <Link className="mobile-muted py-2 text-sm font-semibold underline" href="/admin/operations/unlocated-leads">관리자 위치 수정</Link>}
              </div>}
              {/* 12/26: 목록이 화면 중간에야 보이던 것을 줄인다 — 정렬·지역·업종은 [필터] 안으로. */}
              {filtersOpen ? <div className="mt-2 space-y-2 rounded-lg border border-[var(--mobile-border)] p-2">
                {/* 12/27: 검색칸이 좁아 글자가 잘렸다 — [일괄 변경]은 자주 안 쓰니 [필터] 안으로. */}
                <div className="flex items-center justify-between gap-2"><span className="mobile-muted text-xs font-semibold">여러 곳 골라 동선에 담기 · 보류 · 제외</span><MobileButton className="shrink-0 text-xs" aria-pressed={false} size="sm" variant="secondary" onClick={() => { setBulkMode(true); setBulkSelection([]); setBulkMessage(""); setFiltersOpen(false); }} type="button">일괄 변경</MobileButton></div>
                <div className="grid grid-cols-2 gap-2">
                  <MobileButton className="text-xs" aria-pressed={sort === "sales"} size="sm" variant={sort === "sales" ? "primary" : "secondary"} onClick={() => setSort("sales")} type="button">세일즈 추천</MobileButton>
                  <MobileButton className="text-xs" aria-pressed={sort === "near"} size="sm" variant={sort === "near" ? "primary" : "secondary"} onClick={requestLocation} type="button">가까운 순</MobileButton>
                </div>
                {scopeFilters}
                {page === "leads" && <label className="block text-[13px] font-semibold">동·읍·면
                  <select className="mobile-input mt-1 min-h-11 w-full rounded-md border px-3 text-[15px]" value={selectedDong} onChange={event => setDongFilter(event.target.value)}>
                    <option value="">전체 동·읍·면</option>
                    {dongs.map(dong => <option key={dong} value={dong}>{dong}</option>)}
                  </select>
                </label>}
              </div> : null}
              <div className="mt-2 grid grid-cols-5 gap-1" aria-label="리드 탭">
                {([['all','전체'],['new','새 매장'],['active','진행 중'],['sales','기존'],['reminder','리마인드']] as const).map(([value,label]) => <MobileChip className="min-w-0 justify-center whitespace-nowrap px-1 text-xs max-sm:min-h-11 max-sm:text-[13px]" selected={view === value} key={value} onClick={() => setView(value)} type="button">{label}</MobileChip>)}
              </div>

              {loadState === "loading" ? <StateMessage icon={Loader2} text="영업 후보를 불러오는 중입니다." spin /> : null}
              {loadState === "error" ? <div className="mt-3 rounded-lg bg-rose-50 p-3 text-xs font-semibold text-rose-700"><p>{error}</p><MobileButton className="mt-2 gap-1 text-xs" size="sm" variant="secondary" onClick={() => void loadLeads()} type="button"><RefreshCw className="h-4 w-4" />다시 시도</MobileButton></div> : null}
              {bulkMode ? <div className="mobile-card-raised sticky top-2 z-10 mt-3 flex items-center gap-2 rounded-lg border p-2"><span className="mobile-muted mr-auto text-xs font-semibold">{bulkSelection.length}개 선택</span><MobileButton className="text-xs" size="sm" disabled={!bulkSelection.length || bulkSaving} onClick={() => void addSelectedToVisitPlan()} type="button">동선에 담기</MobileButton><MobileButton className="text-xs" size="sm" variant="warning" disabled={!bulkSelection.length || bulkSaving} onClick={() => void updateSelectedLeads("hold", "보류")} type="button">보류</MobileButton><Button className="text-xs" size="sm" variant="danger" disabled={!bulkSelection.length || bulkSaving} onClick={() => void updateSelectedLeads("exclude", "제외")} type="button">제외</Button></div> : null}
              {bulkMessage ? <p aria-live="polite" className="mobile-muted mt-2 text-xs font-semibold">{bulkMessage}</p> : null}
              {loadState === "ready" ? <div className="mt-3 space-y-2">{visibleLeads.slice(0, 50).map((lead) => <LeadCard showDong={page === "leads"} favorites={favorites} showTabBadge={view === "all"} checked={bulkSelection.includes(lead.id)} key={lead.id} lead={lead} location={location} selectable={bulkMode} onOpen={() => bulkMode ? setBulkSelection((current) => current.includes(lead.id) ? current.filter((id) => id !== lead.id) : [...current, lead.id]) : void openLead(lead)} />)}{visibleLeads.length === 0 ? <StateMessage icon={MapPin} text="조건에 맞는 리드가 없습니다." /> : null}</div> : null}
            </section> : null}

            {page === "history" ? <MySalesRecordsSection key={JSON.stringify([companyId, userId])} leads={leads} onOpen={(lead) => void openLead(lead)} /> : null}
            {/* 12/27: 기록 화면은 위 "다시 연락할 곳"과 같은 내용이라 예전 화면에서만 보인다. */}
            {!page ? <section className="mobile-card order-5 rounded-lg border p-3" id="reminders">
              <div className="flex items-center justify-between"><div><p className="text-sm font-semibold">후속 영업 리마인드</p><p className="mobile-muted text-xs">과거 컨택 후 다시 연락할 매장</p></div><Bell className="h-5 w-5 text-amber-600" /></div>
              <div className="mt-3 space-y-2">{leads.filter((lead) => lead.status === "재연락 예정").slice(0, 10).map((lead) => <Button className="mobile-card-raised flex h-auto min-h-12 w-full justify-between gap-2 py-2 text-left" size="lg" variant="outline" key={lead.id} onClick={() => void openLead(lead)} type="button"><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold max-sm:text-[15px]">{lead.businessName}</span><span className="mobile-muted mt-0.5 block truncate text-xs">{lead.address || "주소 확인 필요"}</span></span><ChevronRight className="h-4 w-4 shrink-0" /></Button>)}{reminderCount === 0 ? <p className="mobile-muted rounded-lg border border-dashed border-[var(--mobile-border)] p-3 text-center text-xs font-semibold">등록된 리마인드가 없습니다.</p> : null}</div>
            </section> : null}
          </div>

          {/* 12/15 D-M5: 기사 화면과 같은 아래 메뉴. 가운데 카메라는 현장 기록이 켜진 회사는 현장 기록, 아니면 가장 가까운 매장 기록. */}
          {!page ? <MobileStaffBottomNav
            active="sales"
            ariaLabel="모바일 배송·영업 바로가기"
            center={fieldRecordsEnabled ? { href: "/mobile/field", label: "현장 기록" } : { label: "가장 가까운 매장 기록", onClick: () => { const nearest = visibleLeads[0]; if (nearest) void openLead(nearest); else setLocationMessage("기록할 주변 매장이 없습니다."); } }}
            sales={canAccessSales}
          /> : null}
        </section>

        {selected ? <BottomSheet onClose={() => setSelected(null)} title={`${selected.businessName} 컨택 기록`}><div>
          <div className="flex items-start justify-between gap-3"><div><span className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${getMobileLeadType(selected) === "new" ? "lead-theme-new bg-[var(--lead-50)] text-[var(--lead-700)]" : "bg-teal-50 text-teal-700"}`}>{getMobileLeadType(selected) === "new" ? "신규 리드" : "영업 리드"}</span><p className="mobile-muted mt-1 text-xs font-semibold">{selected.address || "주소 확인 필요"}</p></div></div>
          <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-[var(--mobile-border)] p-2"><span className="text-xs font-semibold">영업 상태</span><LeadStageSelect compact lead={selected} onAction={saveLeadAction} /></div>
          <div className="mt-3"><LeadContactChannelsPanel lead={selected} onAction={saveLeadAction} onLeadUpdated={(lead) => { setSelected(lead); setLeads((items) => items.map((item) => item.id === lead.id ? lead : item)); }} /></div>
          <div className="mt-3 grid grid-cols-2 gap-2"><Button className="mobile-secondary-action" size="touch" variant="outline" onClick={() => document.getElementById("contact-result")?.scrollIntoView({ behavior: "smooth", block: "center" })} type="button"><MapPin className="h-4 w-4" />방문 결과</Button><a className="mobile-secondary-action inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border text-sm font-semibold" href={selected.kakaoPlaceUrl || `https://map.kakao.com/?q=${encodeURIComponent(selected.address || selected.businessName)}`} rel="noreferrer" target="_blank"><MapPin className="h-4 w-4" />지도</a></div>
          <div className="mt-4 grid gap-2" aria-label="영업 기록 빠른 묶음">
            <Button className="mobile-card-raised text-left text-xs" size="touch" variant="outline" onClick={() => { setResult("관심"); setCollateral(["명함", "단가표"]); setMemo((value) => value || "방문 상담 완료"); }} type="button">방문 · 명함 · 단가표</Button>
            <Button className="mobile-card-raised text-left text-xs" size="touch" variant="outline" onClick={() => { setResult("부재"); setCollateral(["명함"]); setMemo((value) => value || "부재 · 명함 남김"); }} type="button">부재 · 명함 남김</Button>
            {holdModulesEnabled ? <Button className="mobile-card-raised text-left text-xs" size="touch" variant="outline" onClick={() => { setResult("단가표 전달"); setCollateral(["견적서"]); setMemo((value) => value || "견적서 전달"); }} type="button">견적서 전달</Button> : null}
          </div>
          {isLeadBusinessHoursDraftEnabled() ? <section className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3"><p className="text-xs font-semibold text-amber-950">영업시간·브레이크타임 빠른 입력</p><p className="mt-1 text-xs text-amber-800">현재 · {formatLeadBusinessHours(selected.businessHourIntervals || [])}</p><input className="mobile-input mt-2 min-h-11 w-full rounded-lg border px-3 text-sm" onChange={(event) => setBusinessHoursDraft(event.target.value)} placeholder="예: 매일 15:00~17:00 브레이크 · 월 휴무" value={businessHoursDraft} /><MobileButton className="mt-2 w-full text-xs" size="sm" variant="warning" disabled={businessHoursSaving || !businessHoursDraft.trim()} onClick={() => void saveBusinessHours()} type="button">{businessHoursSaving ? "저장 중" : "저장"}</MobileButton></section> : null}
          <div className="mt-4"><label className="text-xs font-semibold" htmlFor="contact-result">방문 결과</label><select className="mobile-input mt-1 min-h-11 w-full rounded-lg border px-3 text-sm" id="contact-result" onChange={(event) => { const value = event.target.value as StandardVisitResult; setResult(value); if (!recontactRulesEnabled && needsVisitFollowUp(value) && !reminderDate) setReminderDate(getDefaultVisitFollowUpDate()); }} value={result}>{STANDARD_VISIT_RESULTS.map((option) => <option key={option}>{option}</option>)}</select></div>
          {photoRequired ? <label className={mobileButtonClass({ variant: "secondary", size: "sm", className: "mt-4 w-full cursor-pointer" })}>{salesPhoto ? "사진 1장 선택됨 · 다시 찍기" : "사진 1장 찍기 (필수)"}<input accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" onChange={event => setSalesPhoto(event.target.files?.[0] || null)} type="file" /></label> : null}
          <fieldset className="mt-4"><legend className="text-xs font-semibold">전달 자료</legend><div className="mt-2 grid grid-cols-2 gap-2">{collateralOptions.filter((item) => holdModulesEnabled || item !== "견적서").map((item) => <label className={`flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-lg border text-xs font-semibold ${collateral.includes(item) ? "mobile-accent-soft" : "border-[var(--mobile-border)]"}`} key={item}><input className="sr-only" type="checkbox" checked={collateral.includes(item)} onChange={() => setCollateral((current) => current.includes(item) ? current.filter((value) => value !== item) : [...current, item])} />{item === "카탈로그" || item === "단가표" ? <MessageCircle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}{item}</label>)}</div></fieldset>
          {recentStructuredOffer ? <section aria-label="최근 구조화 영업 기록" className="mobile-card-raised mt-4 rounded-lg border p-3">
            <p className="text-xs font-semibold">최근 기록 · 읽기 전용</p>
            {recentStructuredOffer.items?.map((item, index) => <p className="mt-1 text-xs" key={`${item.item_name || "품목"}-${index}`}>
              {item.sample_provided ? "샘플" : "영업 단가"} · {item.item_name || "품목 미확인"}
              {item.sample_quantity != null ? ` · 수량 ${item.sample_quantity}` : ""}
              {item.offered_price != null ? ` · ${item.offered_price}원` : ""}
              {item.valid_until ? ` · ${item.valid_until}까지` : ""}
            </p>)}
            {recentStructuredOffer.memo ? <p className="mt-2 whitespace-pre-wrap text-xs">{recentStructuredOffer.memo}</p> : null}
          </section> : null}
          {recentHistoryLoadError ? <p role="status" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{recentHistoryLoadError}</p> : null}
          <details className="mobile-card-raised mt-4 rounded-lg border p-3">
            <summary className="cursor-pointer text-xs font-bold">샘플 · 영업 단가 · 중요 특이사항</summary>
            <div className="mt-3 grid grid-cols-[1fr_92px] gap-2"><input aria-label="샘플 품목" className="mobile-input min-h-11 rounded-lg border px-3 text-sm" onChange={(event) => setSampleItem(event.target.value)} placeholder="샘플 품목" value={sampleItem} /><input aria-label="샘플 수량" className="mobile-input min-h-11 rounded-lg border px-3 text-sm" onChange={(event) => setSampleQuantity(event.target.value)} placeholder="수량" value={sampleQuantity} /></div>
            <div className="mt-2 grid grid-cols-2 gap-2"><input aria-label="영업 단가 품목" className="mobile-input min-h-11 rounded-lg border px-3 text-sm" onChange={(event) => setSalesPriceItem(event.target.value)} placeholder="단가 품목" value={salesPriceItem} /><input aria-label="영업 단가" className="mobile-input min-h-11 rounded-lg border px-3 text-sm" onChange={(event) => setSalesPrice(event.target.value)} placeholder="제시 단가" value={salesPrice} /></div>
            <label className="mt-2 block text-xs font-bold">단가 유효 기간<input className="mobile-input mt-1 min-h-11 w-full rounded-lg border px-3 text-sm" onChange={(event) => setSalesPriceValidUntil(event.target.value)} type="date" value={salesPriceValidUntil} /></label>
            <textarea aria-label="중요 특이사항" className="mobile-input mt-2 min-h-20 w-full rounded-lg border p-3 text-sm" onChange={(event) => setImportantNote(event.target.value)} placeholder="상세 맨 위에 고정할 중요 특이사항" value={importantNote} />
          </details>
          <ActivityMemo memo={memo} saving={saving} setMemo={setMemo} />
          {holdModulesEnabled ? <Button className="mobile-secondary-action mt-3 w-full" size="touch" variant="outline" onClick={() => { setQuoteOpen((current) => !current); setCollateral((current) => current.includes("견적서") ? current : [...current, "견적서"]); }} type="button"><FileText className="h-4 w-4" />{quoteOpen ? "견적 작성 닫기" : "품목 선택·견적 작성"}</Button> : null}
          {holdModulesEnabled && quoteOpen ? <MobileQuoteBuilder contactMemo={memo} leadId={selected.id} onIssued={({ publicUrl }) => { setIssuedQuoteUrl(publicUrl); setCollateral((current) => current.includes("견적서") ? current : [...current, "견적서"]); setSaveMessage("견적 링크가 생성되었습니다. 방문 결과를 선택해 기록하세요."); }} recipientName={selected.businessName} recipientPhone={selected.phone} /> : null}
          {recontactRulesEnabled ? <div className="mt-4"><p className="text-sm text-slate-900">다시 연락: {manualRecontactDate ? reminderDate || "날짜 선택" : recontactRulesState === "error" ? "영업 기준을 불러오지 못했습니다. 저장 시 서버 기준으로 계산합니다." : recontactRulesState === "loading" ? "영업 기준 불러오는 중" : nextRecontactDate(kstToday(), recontactRules[result]) || "자동 일정 없음"}{!manualRecontactDate && recontactRulesState === "ready" && recontactRules[result] !== undefined ? " (자동)" : ""}</p><Button className="mt-2 min-h-11" onClick={() => { setManualRecontactDate(true); setReminderDate(recontactRulesState === "ready" ? nextRecontactDate(kstToday(), recontactRules[result]) || "" : ""); }} type="button" variant="outline">이번만 날짜 바꾸기</Button>{manualRecontactDate ? <input className="mobile-input mt-1 min-h-11 w-full rounded-lg border px-3 text-sm" min={kstToday()} onChange={event => setReminderDate(event.target.value)} type="date" value={reminderDate} /> : null}</div>
            : needsVisitFollowUp(result) ? <div className="mt-4"><label className="text-xs font-semibold" htmlFor="reminder-date">후속 일정 <span className="text-rose-600">필수</span></label><input className="mobile-input mt-1 min-h-11 w-full rounded-lg border px-3 text-sm" id="reminder-date" min={kstToday()} onChange={(event) => setReminderDate(event.target.value)} type="date" value={reminderDate} /></div> : null}
          {saveMessage ? <p className={`mt-3 rounded-lg px-3 py-2 text-xs font-semibold ${/실패|입력해|필수/.test(saveMessage) ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>{saveMessage}</p> : null}
          {photoRequired && queuedPhotoCount > 0 ? <MobileButton className="mt-2 w-full" onClick={() => void flushSalesPhotos()} type="button" variant="secondary">사진 기록 다시 보내기</MobileButton> : null}
          {conversionFailed ? <Button className="mt-2 w-full" size="touch" variant="danger" onClick={() => { setSaving(true); void convertSelectedLead().then(linked => setSaveMessage(linked ? "거래처 연결을 완료했습니다." : "거래처 연결을 취소했습니다.")).catch((error) => setSaveMessage(error instanceof Error ? error.message : "거래처 연결 실패 — 다시 시도해 주세요.")).finally(() => setSaving(false)); }} type="button">거래처 연결 다시 시도</Button> : null}
          {convertedCustomerId ? <div className="mt-3 rounded-lg border border-teal-200 bg-teal-50 p-3 text-xs font-semibold text-teal-900"><p>배송지 · {selected.address || "주소 확인 필요"}</p><p className="mt-1">권역·오늘 코스는 지도에서 바로 확인하고 수정할 수 있습니다.</p><Link className="mt-2 inline-flex min-h-10 items-center rounded-lg bg-teal-700 px-3 text-white" href={`/map?view=customers&customerId=${encodeURIComponent(convertedCustomerId)}`}>지도에서 배송 설정</Link></div> : null}
          <MobileButton className="mt-4 w-full" disabled={saving} onClick={() => void saveContact()} type="button">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{saving ? "저장 중" : photoRequired ? "사진과 컨택 기록 저장" : "컨택 기록 저장"}</MobileButton>
          <div className="mt-5 border-t border-[var(--mobile-border)] pt-4"><p className="text-sm font-semibold">과거 컨택 전체 흐름</p>{historyLoading ? <StateMessage icon={Loader2} text="이력을 불러오는 중입니다." spin /> : <LeadActivityHistory key={selected.id} items={history} renderItem={(item) => <div className="mobile-card-raised rounded-lg border p-3" key={item.id}><div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold">{getVisitResultDisplayLabel(item.result || item.actionType)}</span><span className="mobile-muted text-xs">{item.createdAt}</span></div><p className="mt-2 whitespace-pre-wrap text-xs leading-5">{item.memo || "메모 없음"}</p>{extractReminderDate(item.memo) ? <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-amber-700"><CalendarClock className="h-3.5 w-3.5" />{extractReminderDate(item.memo)} 재연락</p> : null}<p className="mobile-muted mt-1 text-xs">{item.actorName || "담당자 미확인"}</p></div>} />}</div>
        </div></BottomSheet> : null}
      </MobileThemeShell>
      {confirmDialog}
    </main>
  );
}

function Kpi({ label, target, value }: { label: string; target?: number; value: number }) { return <div className="mobile-card-raised rounded-lg border px-2 py-3"><p className="text-xl font-bold text-teal-700">{value}{target ? <span className="text-xs text-slate-400">/{target}</span> : null}</p><p className="mobile-muted mt-1 text-xs font-semibold">{label}</p>{target ? <span className="mt-1 block h-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-teal-600" style={{ width: `${Math.min(100, Math.round((value / target) * 100))}%` }} /></span> : null}</div>; }

const taskCardMeta: Record<MobileSalesTaskKind, { label: string; note: string }> = {
  follow_up: { label: "다시 연락", note: "후속 일정이 잡힌 매장" },
  sms: { label: "문자·010", note: "휴대폰 번호가 있는 매장" },
  dm: { label: "DM·톡톡", note: "SNS로 바로 연락 가능" },
  visit: { label: "방문", note: "주소가 확인된 영업 후보" }
};

function TaskCard({ count, kind, onClick }: { count: number; kind: MobileSalesTaskKind; onClick: () => void }) {
  const meta = taskCardMeta[kind];
  return <CardButton className="mobile-card-raised min-h-24" onClick={onClick}><span className="text-2xl font-bold text-teal-700">{count}</span><span className="mt-1 block text-sm font-semibold">{meta.label}</span><span className="mobile-muted mt-1 block text-xs">{meta.note}</span></CardButton>;
}

function StateMessage({ icon: Icon, spin = false, text }: { icon: typeof MapPin; spin?: boolean; text: string }) { return <div className="mobile-muted mt-3 flex min-h-20 items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--mobile-border)] text-xs font-semibold"><Icon className={`h-4 w-4 ${spin ? "animate-spin" : ""}`} />{text}</div>; }

function toNumericString(value: string) {
  const normalized = value.replaceAll(",", "").trim();
  return /^\d+(?:\.\d+)?$/.test(normalized) ? normalized : "";
}

function LeadCard({ showDong = false, checked = false, favorites, lead, location, onOpen, selectable = false, showTabBadge = true }: { showDong?: boolean; showTabBadge?: boolean; checked?: boolean; favorites?: ReturnType<typeof useLeadFavorites>; lead: PermitLeadItem; location: LocationPoint | null; onOpen: () => void; selectable?: boolean }) {
  const dong = showDong ? leadRegionDong(lead) : "";
  const leadDistance = distanceKm(location, lead);
  const starred = favorites?.favoriteIds.has(lead.id) ?? false;
  const tab = getLeadWorkflowTab(lead, favorites?.loadedFavoriteIds.has(lead.id) ?? false);
  const tabLabel = tab === "new" ? "새 매장" : tab === "active" ? "진행 중" : tab === "closed" ? "끝남" : "기존";
  // 12/15 대표: 영업하는 매장은 ★로 표시해 팔로업. PC 리드 ★과 같은 회사 공용 즐겨찾기.
  return (
    // 12/26: ★를 카드 안 상호명 왼쪽에(카드 테두리 하나로 묶음). 꼬리표는 PC 탭과 같은 이름.
    <div className={`mobile-card flex items-center rounded-lg border ${checked ? "border-teal-600" : ""}`}>
    {favorites?.status === "ready" && !selectable ? <Button aria-label={starred ? `${lead.businessName} 팔로업 해제` : `${lead.businessName} 팔로업 ★`} aria-pressed={starred}
      className={`shrink-0 text-xl ${starred ? "text-amber-500" : "text-slate-300"}`} disabled={favorites.busyLeadId === lead.id}
      onClick={() => void favorites.toggle(lead.id)} size="icon" type="button" variant="ghost">★</Button> : null}
    <MobileCardButton aria-pressed={selectable ? checked : undefined} className="flex min-w-0 flex-1 items-center gap-2 !border-0 !bg-transparent py-2 pl-1 pr-3 !shadow-none" selected={checked} onClick={onOpen} type="button">
      {selectable ? <span aria-hidden="true" className={`grid h-5 w-5 shrink-0 place-items-center rounded border text-xs ${checked ? "border-teal-600 bg-teal-600 text-white" : "border-[var(--mobile-border)]"}`}>{checked ? "✓" : ""}</span> : null}
      {showTabBadge ? <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-semibold ${tab === "new" ? "lead-theme-new bg-[var(--lead-50)] text-[var(--lead-700)]" : tab === "active" ? "bg-amber-50 text-amber-800" : "bg-teal-50 text-teal-700"}`}>{tabLabel}</span> : null}
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{lead.businessName}</span>{dong && <span className="mobile-muted block break-words text-[13px] sm:hidden">{dong}</span>}<span className="mobile-muted block truncate text-xs max-sm:text-[13px]">{lead.status} · {lead.address || lead.jurisdiction || "주소 확인 필요"}</span></span>
      <span className="shrink-0 text-right max-sm:[&>span]:text-[13px]"><span className="block text-xs font-semibold">{lead.scoreTotal}점</span>{leadDistance != null ? <span className="mobile-muted block text-xs">{leadDistance.toFixed(1)}km</span> : null}</span>
      {!selectable && <span className="mobile-accent flex shrink-0 items-center text-[13px] font-semibold sm:hidden"><Target aria-hidden="true" className="mr-1 h-4 w-4" />{tab === "active" ? "연락 기록 보기" : "상세"}</span>}<ChevronRight className="mobile-accent h-4 w-4 shrink-0 max-sm:hidden" />
    </MobileCardButton>
    </div>
  );
}


type MySalesRecordItem = { id: string; leadId: string; businessName: string; actionType: string; result?: string; memo?: string; followUpAt?: string; createdAt: string };

/** 12/26: [기록] 탭 — 내가 남긴 최근 7일 기록과 다시 연락할 곳(지난 날짜가 맨 위, 빨간색). */
function MySalesRecordsSection({ leads, onOpen }: { leads: PermitLeadItem[]; onOpen: (lead: PermitLeadItem) => void }) {
  const [data, setData] = useState<{ recent: MySalesRecordItem[]; upcoming: MySalesRecordItem[]; todayCount: number; weekCount: number } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    fetch("/api/mobile/my-sales-records", { cache: "no-store" })
      .then(async (response) => { if (!response.ok) throw new Error(); return response.json(); })
      .then((payload) => { if (active) setData(payload); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
  const [unavailableId, setUnavailableId] = useState<string | null>(null);
  const open = (leadId: string) => {
    const lead = leads.find(item => item.id === leadId);
    setUnavailableId(lead ? null : leadId);
    if (lead) onOpen(lead);
  };
  return (
    <section className="mobile-card order-4 rounded-lg border p-3" aria-label="내 영업 기록">
      <p className="text-sm font-semibold">내 영업 기록</p>
      {data ? <dl aria-label="기록 건수" className="mt-2 grid grid-cols-2 gap-2">
        <div className="rounded-lg border px-3 py-2"><dt className="mobile-muted text-xs font-semibold">오늘</dt><dd className="text-xl font-bold text-teal-700">{data.todayCount}건</dd></div>
        <div className="rounded-lg border px-3 py-2"><dt className="mobile-muted text-xs font-semibold">최근 7일</dt><dd className="text-xl font-bold">{data.weekCount}건</dd></div>
      </dl> : null}
      {!data && !failed ? <StateMessage icon={Loader2} text="기록을 불러오는 중입니다." spin /> : null}
      {failed ? <p className="mt-2 text-xs font-semibold text-rose-700" role="alert">기록을 불러오지 못했습니다.</p> : null}
      {data ? <>
        <section className="mt-4 space-y-2" aria-label="다시 연락할 곳">
        <h3 className="text-sm font-bold">다시 연락할 곳 · {data.upcoming.length}건</h3>
        <div className="mt-1 space-y-1">
          {data.upcoming.length ? data.upcoming.map((item) => {
            const due = (item.followUpAt || "").slice(0, 10);
            return <div key={item.id}>
              <MobileCardButton className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left" onClick={() => open(item.leadId)} type="button">
              <span className="min-w-0 truncate text-sm font-semibold">{item.businessName}</span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${due < today ? "bg-rose-50 text-rose-700" : due === today ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-600"}`}>{due < today ? "기한 지남 · " : ""}{due === today ? "오늘" : due.slice(5).replace("-", "/")}</span>
              </MobileCardButton>
              {unavailableId === item.leadId && !leads.some(lead => lead.id === item.leadId) && (
                <p role="alert" className="mobile-muted px-3 py-2 text-sm">현재 목록에서 이 방문처를 열 수 없습니다. 리드 목록에서 지역·업종 필터와 조회 권한을 확인해 주세요.</p>
              )}
            </div>;
          }) : <p className="mobile-muted rounded-lg border border-dashed p-2 text-center text-xs">다시 연락할 날짜를 잡은 곳이 없습니다.</p>}
        </div>
        </section>
        <SalesActivityList recent={data.recent} availableIds={new Set(leads.map(lead => lead.id))} onOpen={open} />
      </> : null}
    </section>
  );
}

function visitRouteStorageKey() {
  return `maju:visit-route:${new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" })}`;
}

type VisitRoutePlan = { stops: Array<{ id: string; lat: number; lng: number; order: number; fromPrevMeters: number }>; totalMeters: number; totalMinutes: number };
const ROUTE_PREFS_STORAGE_KEY = "maju:visit-route:prefs:v1";

/** 시트 맨 위: 다음 매장 길 안내 버튼과 동선 요약. 위치가 없으면 위치부터 잡게 한다. */
function routeNextInfo(plan: VisitRoutePlan | null, byId: ReadonlyMap<string, RouteNearby>, hasLocation: boolean, onLocate: () => void, source: "plan" | "nearby" = "nearby", road?: { distanceM: number; durationSec: number } | null, extra?: { budget: number; doneToday: number; message: string; mode: TravelMode }) {
  const done = extra?.doneToday ? `오늘 넣고 옴 ${extra.doneToday}곳 · ` : "";
  if (!hasLocation) return { label: "내 위치 잡고 동선 만들기", onPress: onLocate, summary: `${done}내 위치에서 시간 안에 가장 많이 들를 순서를 만듭니다.` };
  const first = plan?.stops[0];
  const next = first ? byId.get(first.id) : undefined;
  if (!plan || !first || !next) return { label: "내 위치 다시 잡기", onPress: onLocate, summary: `${done}근처에 들를 매장이 없습니다. 쓸 시간을 늘리거나 조금 이동한 뒤 다시 잡아 보세요.` };
  const mode = extra?.mode ?? "walk";
  const head = source === "plan" ? `오늘 내 동선 ${plan.stops.length}곳` : `${TRAVEL_MODES[mode].label} ${extra?.budget ?? 60}분 · ${plan.stops.length}곳`;
  const distance = road?.distanceM ? `${mode === "car" ? "차 길" : "걷는 길"} ${formatRouteDistance(road.distanceM)}` : `약 ${formatRouteDistance(plan.totalMeters)}`;
  return {
    label: `1. ${next.name} 길 안내`,
    message: extra?.message || undefined,
    onPress: () => void startKakaoNavi({ address: next.address, name: next.name, point: { lat: first.lat, lng: first.lng } }),
    // 12/28: 실제 길 시간이 있으면 그 시간 + 넣는 시간으로(직선 어림 대신).
    summary: `${done}${head} · ${distance} · 넣는 시간 포함 약 ${road?.durationSec ? Math.round(road.durationSec / 60 + plan.stops.length * TRAVEL_MODES[mode].dwellMinutes) : plan.totalMinutes}분${road?.distanceM ? "" : " (직선거리)"}`
  };
}
