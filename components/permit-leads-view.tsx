"use client";
import { LeadIndustryKakaoPanel } from "@/components/leads/lead-industry-kakao-panel";
import { SalesRoutePlanner } from "@/components/leads/sales-route-planner";
import { MultiSelectMenu } from "@/components/ui/multi-select-menu";
import { STANDARD_LEAD_INDUSTRIES } from "@/domains/lead/industry-classification";
import { Chip } from "@/components/ui/chip";
import { TabButton, tabSegmentGroupClass } from "@/components/ui/tab-button";
import { ListRowButton } from "@/components/ui/list-row-button";
import { Button } from "@/components/ui/button";
import { useConfirm, type ConfirmOptions } from "@/components/ui/confirm-dialog";
import { StoreAreaRangeFilter, readStoredStoreAreaUnit } from "@/components/map/store-area-range-filter";
import { formatStoreArea, formatStoreAreaFilterLabel, hasStoreAreaFilter, matchesStoreAreaFilter, type StoreAreaFilter, type StoreAreaUnit } from "@/domains/lead/store-area";
import { StoreSignupBadge, useStoreSignupStatus } from "@/components/store-signup-badge";
import { LeadStoreSignupPanel } from "@/components/lead-store-signup-panel";
import { LeadLinkReviewPanel } from "@/components/lead-link-review-panel";
import { StoreInquiryList } from "@/components/store-inquiry-list";
import { copyText } from "@/lib/copy-text";
import { kstToday } from "@/domains/shared/kst-date";
import { isClosedLead } from "@/lib/leads";
import { isHiddenLeadStatus } from "@/domains/lead/map-filters";

import { LeadChangeHistory } from "@/components/lead-change-history";
import { DistributorKakaoDrawer } from "@/components/distributor-kakao-drawer";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  CalendarDays,
  Check,
  ChevronDown,
  CircleSlash,
  Copy,
  Crosshair,
  Download,
  ExternalLink,
  EyeOff,
  FileImage,
  Instagram,
  ListFilter,
  Loader2,
  MapPin,
  MapPinPlus,
  MessageCircle,
  MessageSquareText,
  Phone,
  Radar,
  RefreshCw,
  Search,
  Send,
  Truck,
  Trash2,
  Upload,
  UserCheck,
  X
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getDefaultVisitFollowUpDate, needsVisitFollowUp, STANDARD_VISIT_RESULTS, VISIT_RESULT_ACTION_TYPE } from "@/domains/lead/visit-results";
import { formatLeadBusinessHours, getLeadVisitAvailability } from "@/domains/lead/business-hours";
import { formatKoreanPhoneNumber, getSafeNaverTalktalkUrl, isMobilePhoneNumber, type LeadContactFilterChannel } from "@/domains/lead/contact-channels";
import { compareLeadListDefault, formatLeadOpenDateAge, leadPriorityBadge } from "@/domains/lead/lead-list";
import { displayLeadNextAction, isLeadUncontacted } from "@/domains/lead/next-action";
import { leadDocumentEntryHref, type LeadDocumentEntryAccess } from "@/domains/lead/document-entry";
import { getAdjacentLeadIds } from "@/domains/lead/detail-navigation";
import { buildPlaceSearchLinks } from "@/lib/place-links";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import {
  isLeadBusinessHoursDraftEnabled,
  isLeadNativeAttachmentsEnabled,
  isStoreDeliveryProofHistoryEnabled,
} from "@/lib/feature-modules";
import { readLocalJson } from "@/lib/route-map-utils";
import { LoadingState } from "@/components/ui/state";
import { CustomerAttachmentUploadPanel } from "@/components/customer-attachment-upload-panel";
import { KakaoAddressMap, KakaoMapMarker } from "@/components/kakao-address-map";
import { SalesAreaSelector } from "@/components/sales-area-selector";
import { LeadContactChannelsPanel, type LeadContactChannelTarget } from "@/components/lead-contact-channels-panel";
import { LeadStageSelect } from "@/components/lead-stage-select";
import { InstagramCandidateFinder } from "@/components/instagram-candidate-finder";
import { GovSyncOverview } from "@/components/gov-sync-overview";
import { LeadRouteStopButton } from "@/components/lead-route-stop-button";
import { LEAD_FAVORITE_MARKER_COLOR, LeadFavoriteButton, LeadFavoriteFilter } from "@/components/lead-favorite-button";
import { useLeadFavorites } from "@/components/use-lead-favorites";
import { LeadBulkFetchControl } from "@/components/lead-bulk-fetch-control";
import { LeadDmQueue } from "@/components/lead-dm-queue";
import { normalizeLeadServerSearch, shouldUseLeadServerSearch } from "@/domains/lead/lead-search";
import { compareActiveLeads, getLeadWorkflowTab, LEAD_WORKFLOW_TABS, leadWorkflowPageMode, parseLeadWorkflowTab, type LeadWorkflowTab } from "@/domains/lead/workflow-tab";
import { PlaceLinkBadges } from "@/components/place-link-badges";
import { PermitLeadActionItem, PermitLeadItem, PermitLeadPeriod, PermitLeadQueues } from "@/lib/store";
import {
  BulkLeadActionBusy,
  CompanyLeadSearchRegion,
  GovSyncResult,
  KakaoKeywordLeadSweepResult,
  LIST_PAGE_SIZE_OPTIONS,
  LeadOpenDateFilterMode,
  ListPageSize,
  NearbyPermitLeadResult,
  PERMIT_ACTION_OPTIONS,
  PERMIT_LEAD_TYPE_DESCRIPTION,
  PERMIT_LEAD_TYPE_LABEL,
  PERMIT_PERIOD_BADGE_LABEL,
  PERMIT_PERIOD_OPTIONS,
  PermitLeadActionIntent,
  PermitLeadActionKind,
  PermitLeadActionResult,
  PermitLeadEnrichResponse,
  PermitLeadSourceStatus,
  PermitUploadResult,
  QUOTE_DRAFT_UPDATED_EVENT,
  QUOTE_FOLLOW_UP_STATUS_FILTER,
  QuoteDraft,
  QuoteSubject,
  SeoulSyncResult,
  StoreRow,
  buildLeadDmScript,
  buildOutboundItemNotes,
  formatLeadOpenDateFilterLabel,
  getLeadConfidence,
  getLeadInstagramHandle,
  getLeadInstagramSearchTokens,
  getLeadInstagramSearchUrl,
  getPermitLeadOpenDate,
  getPermitLeadQuoteSubject,
  getPermitLeadTableAction,
  getPermitLeadType,
  isPermitLeadInOpenDateFilter,
  isPermitLeadUnscored,
  localStoreKeys,
  normalizeInstagramHandleValue,
  normalizeLeadSearchToken,
  parsePermitExcelFile,
  permitGradeToneClassName,
  permitLeadActionLabel,
  quoteDraftId,
  readQuoteDraft,
  withPermitLeadCompanyQuery
} from "@/components/sales-route-map-workspace";

const PERMIT_GRADE_SORT_WEIGHT: Record<string, number> = { A: 3, B: 2, C: 1 };

function getPermitLeadRecommendationTags(lead: PermitLeadItem, topIndustries: readonly string[] = []): string[] {
  const tags: string[] = [];
  if (lead.leadPeriod === "today" || lead.leadPeriod === "week") tags.push("개업 임박");
  const routeFit = lead.scoreBreakdown?.route_fit_score ?? 0;
  if (routeFit >= 15) tags.push("기거래처 인근");
  else if (routeFit >= 11) tags.push("기거래처 근접");
  if ((lead.scoreBreakdown?.top_industry_match ?? 0) >= 1 || topIndustries.includes(lead.industryPrimary)) tags.push("주력 업종");
  if ((lead.scoreBreakdown?.place_activity_score ?? 0) >= 10) tags.push("리뷰 활발");
  if ((lead.scoreBreakdown?.keyword_demand_score ?? 0) >= 10) tags.push("검색 수요 높음");
  return tags;
}

function getLeadInstagramWebSearchUrl(lead: PermitLeadItem): string {
  const regionTokens = (lead.address || lead.jurisdiction || "")
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .join(" ");
  const query = [`"${lead.businessName}"`, regionTokens, lead.industryPrimary, "인스타그램", "site:instagram.com"]
    .filter(Boolean)
    .join(" ");
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

// 2026-08-24 피드백: "전반적으로 속도가 더뎌, 빠른 속도가 중요할 것 같아" — 신규 리드 탭(PermitLeadsView +
// PermitLeadDetailPanel)이 지도 홈 컴포넌트 파일의 약 4분의 1을 차지하고 있어서, 지도·거래처·코스
// 탭만 보는 사용자도 이 코드를 전부 내려받고 있었습니다. next/dynamic으로 별도 청크로 분리해,
// "리드" 탭을 실제로 열 때만 이 파일의 JS를 내려받도록 합니다.

export function PermitLeadsView({ detailMode = "drawer", initialLeadId, onOpenQuote, stores }: {
  readonly detailMode?: "drawer" | "page";
  readonly initialLeadId?: string;
  readonly onOpenQuote?: (lead: PermitLeadItem) => void;
  readonly stores: StoreRow[];
}) {
  const { confirm, confirmDialog } = useConfirm();
  const [leads, setLeads] = useState<PermitLeadItem[]>([]);
  const [queues, setQueues] = useState<PermitLeadQueues | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [refreshingLeads, setRefreshingLeads] = useState(false);
  const [viewMode, setViewMode] = useState<"table" | "map">("table");
  // CC-21: 유통사|매장 대상 탭. 서버가 DISTRIBUTOR_SALES 회사에만 distributorSales=true를 내려 보여 준다(다른 회사는 탭이 없고 매장만).
  const [distributorSales, setDistributorSales] = useState(false);
  const [kakaoDrawer, setKakaoDrawer] = useState(false);
  const [targetType, setTargetType] = useState<"restaurant" | "distributor">("restaurant");
  const [documentEntry, setDocumentEntry] = useState<LeadDocumentEntryAccess>({ canCreateQuote: false, canCreateSheet: false });

  const [periodFilter, setPeriodFilter] = useState<"all" | PermitLeadPeriod>("all");
  // 12/26 대표: 탭은 일의 순서(새 매장 · 진행 중 · 기존 매장 · 끝난 리드). URL ?tab= 으로 고정한다.
  // 서버가 알려 준 조건 전체 건수. 받아 온 수(leads.length)보다 크면 "상위 n곳만 보는 중"을 알린다.
  const [leadServerTotal, setLeadServerTotal] = useState(0);
  // 12/27: 받아 둔 범위 밖(예: 끝난 리드 6천여 곳) 매장도 찾게, 검색어를 잠시 뒤 서버로도 보낸다.
  const [serverSearch, setServerSearch] = useState("");
  const [dmQueueOpen, setDmQueueOpen] = useState(false);
  const [workflowTab] = useState<LeadWorkflowTab>(() => {
    if (typeof window === "undefined") return "new";
    const params = new URLSearchParams(window.location.search);
    return parseLeadWorkflowTab(params.get("tab"), params.get("type") || params.get("leadType"));
  });
  const [openDateFilterMode, setOpenDateFilterMode] = useState<LeadOpenDateFilterMode>("all");
  const [openDateYear, setOpenDateYear] = useState("");
  const [openDateMonth, setOpenDateMonth] = useState("");
  const [openDateStart, setOpenDateStart] = useState("");
  const [openDateEnd, setOpenDateEnd] = useState("");
  const [industryFilter, setIndustryFilter] = useState<string[]>([]);
  const [actionFilter, setActionFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  // 11/4: 지도에서 쓰던 핵심 필터(영업 지역·규모·리마인드)를 리드 목록에도 둡니다.
  const [regionFilter, setRegionFilter] = useState("");
  // 12/29: 시·군·구 다음 단계 — 행정동·읍·면. 지역을 바꾸면 비운다.
  const [dongFilter, setDongFilter] = useState("");
  const [regionBaseOptions, setRegionBaseOptions] = useState<Array<[string, number]>>([]);
  const [areaFilter, setAreaFilter] = useState<StoreAreaFilter>({});
  const [areaUnit, setAreaUnit] = useState<StoreAreaUnit>("pyeong");
  useEffect(() => { setAreaUnit(readStoredStoreAreaUnit()); }, []);
  const [reminderOnly, setReminderOnly] = useState(false);
  const [gradeFilter, setGradeFilter] = useState("");
  const [hasPhoneOnly, setHasPhoneOnly] = useState(false);
  const [hasInstagramOnly, setHasInstagramOnly] = useState(false);
  const [hasTalktalkOnly, setHasTalktalkOnly] = useState(false);
  const [hasEmailOnly, setHasEmailOnly] = useState(false);
  const [hasFaxOnly, setHasFaxOnly] = useState(false);
  const [uncontactedOnly, setUncontactedOnly] = useState(false);
  const storeSignupStatus = useStoreSignupStatus();
  const [storeSignupOnly, setStoreSignupOnly] = useState(false);
  const [kakaoMatchFilter, setKakaoMatchFilter] = useState<"" | "matched_no_phone" | "unregistered" | "needs_confirmation">("");
  const [businessHoursFilter, setBusinessHoursFilter] = useState<"" | "available" | "break">("");
  const [excludeExcluded, setExcludeExcluded] = useState(true);
  const [showClosedOrNonTarget, setShowClosedOrNonTarget] = useState(false);
  const [showOutsideSalesArea, setShowOutsideSalesArea] = useState(false);
  const [showExistingCustomers, setShowExistingCustomers] = useState(false);
  const [showTemporaryOperations, setShowTemporaryOperations] = useState(false);
  const [salesRegionsConfigured, setSalesRegionsConfigured] = useState(true);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [tableSearch, setTableSearch] = useState("");
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
  const [bulkMessage, setBulkMessage] = useState("");
  const [bulkActionBusy, setBulkActionBusy] = useState<BulkLeadActionBusy>("");
  const [dismissingLeadId, setDismissingLeadId] = useState("");
  const [bulkNextActionDate, setBulkNextActionDate] = useState("");
  const [leadPage, setLeadPage] = useState(1);
  const [leadPageSize, setLeadPageSize] = useState<ListPageSize>(30);
  const [showMoreLeadColumns, setShowMoreLeadColumns] = useState(false);
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const favorites = useLeadFavorites(leads.map((lead) => lead.id));

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadResult, setUploadResult] = useState<PermitUploadResult | null>(null);
  const [uploadWarning, setUploadWarning] = useState("");
  const [govSyncBusy, setGovSyncBusy] = useState(false);
  const [govSyncResult, setGovSyncResult] = useState<GovSyncResult | null>(null);
  const [govSyncWarning, setGovSyncWarning] = useState("");
  const [seoulSyncBusy, setSeoulSyncBusy] = useState(false);
  const [seoulSyncResult, setSeoulSyncResult] = useState<SeoulSyncResult | null>(null);
  const [seoulSyncWarning, setSeoulSyncWarning] = useState("");
  // 2026-09-07 피드백("데이터양이 많아 시간이 오래걸리면 시간은 넉넉하고 끊어서 진행하면 더
  // 자세한 데이터가 있지 않을까 싶어") 대응: 한 번의 자동 수집은 시간 제한 때문에 전체 데이터의
  // 한 구간만 훑습니다. "이어서 계속" 버튼/자동 반복이 매번 nextStartPage를 이어 넘겨 짧은 시간에
  // 훨씬 넓은 구간(결국 전국 전체 한 바퀴)을 훑을 수 있게 합니다.
  const [govChainRunning, setGovChainRunning] = useState(false);
  const [govChainRounds, setGovChainRounds] = useState(0);
  const [govChainTotals, setGovChainTotals] = useState({ fetched: 0, inserted: 0, updated: 0 });
  const govChainStopRef = useRef(false);
  const [seoulChainRunning, setSeoulChainRunning] = useState(false);
  const [seoulChainRounds, setSeoulChainRounds] = useState(0);
  const [seoulChainTotals, setSeoulChainTotals] = useState({ fetched: 0, inserted: 0, updated: 0 });
  const seoulChainStopRef = useRef(false);
  const [showSourceDetails, setShowSourceDetails] = useState(false);
  const [sourceStatus, setSourceStatus] = useState<PermitLeadSourceStatus | null>(null);

  // "영업리드(신규리드, 개업일자 아님)" 확장 탐색 — 2026-08-31 피드백: 개업일자와 무관하게 이미
  // 운영 중인 매장까지 카카오 로컬 키워드 검색으로 찾아온다. 반경 자동(등록 거래처) + 고객사
  // 지정 지역을 함께 기준점으로 쓴다.
  const [keywordSearchRegions, setKeywordSearchRegions] = useState<CompanyLeadSearchRegion[]>([]);
  const [newRegionLabel, setNewRegionLabel] = useState("");
  const [regionBusy, setRegionBusy] = useState(false);
  const [regionMessage, setRegionMessage] = useState("");
  const [keywordSweepBusy, setKeywordSweepBusy] = useState(false);
  const [keywordSweepResult, setKeywordSweepResult] = useState<KakaoKeywordLeadSweepResult | null>(null);
  const [keywordSweepWarning, setKeywordSweepWarning] = useState("");

  const anySyncBusy = govSyncBusy || seoulSyncBusy || govChainRunning || seoulChainRunning;
  const [recommendBusy, setRecommendBusy] = useState(false);
  const [recommendMessage, setRecommendMessage] = useState("");
  const [recommendTopIndustries, setRecommendTopIndustries] = useState<string[]>([]);

  const [selectedLead, setSelectedLead] = useState<PermitLeadItem | null>(null);
  const [selectedLeadIntent, setSelectedLeadIntent] = useState<PermitLeadActionIntent>("");
  // 2026-10-25: 리드 상세를 열면 주소에 ?lead=를 남겨 브라우저·휴대폰 뒤로가기로 목록에 돌아오게 합니다.
  const selectedLeadId = selectedLead?.id || "";
  const leadsForHistoryRef = useRef<PermitLeadItem[]>([]);
  leadsForHistoryRef.current = leads;
  const leadHistoryReadyRef = useRef(false);
  const leadHistoryPushedRef = useRef(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (detailMode === "page") return;
    const params = new URLSearchParams(window.location.search);
    if (!leadHistoryReadyRef.current) {
      leadHistoryReadyRef.current = true;
      return;
    }
    // 상세를 닫을 때 방금 쌓은 기록이면 한 칸 뒤로(닫은 뒤 뒤로가기로 상세가 다시 열리지 않도록).
    if (!selectedLeadId && params.has("lead") && leadHistoryPushedRef.current) {
      leadHistoryPushedRef.current = false;
      window.history.back();
      return;
    }
    if (selectedLeadId) params.set("lead", selectedLeadId);
    else params.delete("lead");
    const next = `${window.location.pathname}${params.size ? `?${params.toString()}` : ""}${window.location.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== current) {
      // 상세 → 다른 상세로 바꿀 때는 기록을 늘리지 않고 바꿔치기합니다(뒤로가기 한 번이면 목록).
      if (selectedLeadId && new URLSearchParams(window.location.search).has("lead")) window.history.replaceState(null, "", next);
      else window.history.pushState(null, "", next);
      leadHistoryPushedRef.current = Boolean(selectedLeadId);
    }
  }, [detailMode, selectedLeadId]);
  useEffect(() => {
    if (detailMode === "page") return;
    const onPopState = () => {
      leadHistoryPushedRef.current = false;
      const leadId = new URLSearchParams(window.location.search).get("lead");
      if (!leadId) {
        setSelectedLead(null);
        setSelectedLeadIntent("");
        return;
      }
      setSelectedLead((current) => (current?.id === leadId ? current : leadsForHistoryRef.current.find((item) => item.id === leadId) || null));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [detailMode]);
  const [actionMessage, setActionMessage] = useState("");
  const [quoteDraftRevision, setQuoteDraftRevision] = useState(0);

  const [nearbyOpen, setNearbyOpen] = useState(false);
  const [anchorMode, setAnchorMode] = useState<"customer" | "all">("customer");
  const [anchorCustomerId, setAnchorCustomerId] = useState("");
  const [radiusKm, setRadiusKm] = useState(5);
  const [nearbySearching, setNearbySearching] = useState(false);
  const [nearbyResult, setNearbyResult] = useState<NearbyPermitLeadResult | null>(null);
  const [nearbyError, setNearbyError] = useState("");
  const [showNearbyOnly, setShowNearbyOnly] = useState(false);

  // "신규 리드"(인허가 최신순, 기본) vs "영업리드"(키워드 검색량순) — 2026-08-20 피드백: "신규리드 >
  // 인허가데이터로 진행 / 영업리드 > 키워드 검색량 순으로 진행". 검색량 점수는 네이버 데이터랩으로
  // 조회해 DB(keyword_volume)에 캐시하고, 화면은 그 값으로 로컬 정렬만 다시 합니다.
  const [leadQualityMode] = useState<"permit" | "keyword">(() => {
    if (typeof window === "undefined") return "permit";
    const params = new URLSearchParams(window.location.search);
    return leadWorkflowPageMode(parseLeadWorkflowTab(params.get("tab"), params.get("type") || params.get("leadType")));
  });
  const [keywordVolumeScores, setKeywordVolumeScores] = useState<Record<string, number>>({});
  const [keywordVolumeLoading, setKeywordVolumeLoading] = useState(false);
  const [keywordVolumeConfigured, setKeywordVolumeConfigured] = useState(true);
  const filterStateReadyRef = useRef(false);
  // 12/26: 저장된 필터를 읽기 전에 한 번, 읽은 뒤 한 번 — 처음 열 때 같은 요청이 두 번 나가 첫 접속(서버가 깨어나는 중)에
  // 서로 시간을 잡아먹었다. 저장 필터를 읽은 뒤 한 번만 부른다.
  const [filtersRestored, setFiltersRestored] = useState(false);
  const leadRequestSeqRef = useRef(0);
  const [selectionRestored, setSelectionRestored] = useState(false);
  const selectionStorageKey = useMemo(() => {
    if (typeof window === "undefined") return "";
    const companyId = new URLSearchParams(window.location.search).get("companyId") || "default";
    return `maju:permit-leads:selection:${companyId}:${leadQualityMode}`;
  }, [leadQualityMode]);

  type LeadTableSortKey = "businessName" | "priority" | "grade" | "industryPrimary" | "instagram" | "nextAction" | "openDate" | "phone" | "review" | "status";
  const [tableSortKey, setTableSortKey] = useState<LeadTableSortKey | null>(null);
  const [tableSortDirection, setTableSortDirection] = useState<"asc" | "desc">("asc");
  function toggleTableSort(key: LeadTableSortKey) {
    if (tableSortKey === key) {
      setTableSortDirection((current) => (current === "asc" ? "desc" : "asc"));
    } else {
      setTableSortKey(key);
      setTableSortDirection(key === "grade" || key === "review" ? "desc" : "asc");
    }
  }

  // 신규 개업 탐색과 운영 매장 영업은 목적이 다르므로 각 화면의 검색·필터를 따로 기억합니다.
  // 화면을 오가거나 상세 작업 뒤 돌아와도 검토하던 후보군이 사라지지 않게 보존합니다.
  // 2026-12-15 대표 "필터 고정해놓으면 계속 고정이 되야하는데 풀린다": 탭을 닫거나 새 탭에서 열면 지워지던
  // 세션 저장(sessionStorage)을 이 브라우저에 계속 남는 저장(localStorage)으로 바꿨다. 예전 세션 값은 한 번 옮겨 읽는다.
  useEffect(() => {
    const storageKey = `maju:permit-leads:filters:${leadQualityMode}`;
    filterStateReadyRef.current = false;
    try {
      const saved = JSON.parse(window.localStorage.getItem(storageKey) || window.sessionStorage.getItem(storageKey) || "null") as null | {
        actionFilter?: string;
        areaFilter?: StoreAreaFilter;
        businessHoursFilter?: "" | "available" | "break";
        excludeExcluded?: boolean;
        favoriteOnly?: boolean;
        gradeFilter?: string;
        hasInstagramOnly?: boolean;
        hasPhoneOnly?: boolean;
        hasTalktalkOnly?: boolean;
        hasEmailOnly?: boolean;
        hasFaxOnly?: boolean;
        uncontactedOnly?: boolean;
        kakaoMatchFilter?: "" | "matched_no_phone" | "unregistered" | "needs_confirmation";
        industryFilter?: string | string[];
        openDateEnd?: string;
        openDateFilterMode?: LeadOpenDateFilterMode;
        openDateMonth?: string;
        openDateStart?: string;
        openDateYear?: string;
        periodFilter?: "all" | PermitLeadPeriod;
        regionFilter?: string;
        reminderOnly?: boolean;
        showAdvancedFilters?: boolean;
        showClosedOrNonTarget?: boolean;
        showExistingCustomers?: boolean;
        showOutsideSalesArea?: boolean;
        showTemporaryOperations?: boolean;
        statusFilter?: string;
        storeSignupOnly?: boolean;
        tableSearch?: string;
      };
      if (saved) {
        setActionFilter(saved.actionFilter || "");
        setAreaFilter(saved.areaFilter || {});
        setBusinessHoursFilter(saved.businessHoursFilter || "");
        setExcludeExcluded(saved.excludeExcluded ?? true);
        setFavoriteOnly(Boolean(saved.favoriteOnly));
        setGradeFilter(saved.gradeFilter || "");
        setHasInstagramOnly(Boolean(saved.hasInstagramOnly));
        setHasPhoneOnly(Boolean(saved.hasPhoneOnly));
        setHasTalktalkOnly(Boolean(saved.hasTalktalkOnly));
        setHasEmailOnly(Boolean(saved.hasEmailOnly));
        setHasFaxOnly(Boolean(saved.hasFaxOnly));
        setUncontactedOnly(Boolean(saved.uncontactedOnly));
        setKakaoMatchFilter(saved.kakaoMatchFilter || "");
        setIndustryFilter(Array.isArray(saved.industryFilter) ? saved.industryFilter.filter((value) => typeof value === "string") : saved.industryFilter ? [saved.industryFilter] : []);
        setOpenDateEnd(saved.openDateEnd || "");
        setOpenDateFilterMode(saved.openDateFilterMode || "all");
        setOpenDateMonth(saved.openDateMonth || "");
        setOpenDateStart(saved.openDateStart || "");
        setOpenDateYear(saved.openDateYear || "");
        setPeriodFilter(saved.periodFilter || "all");
        setRegionFilter(saved.regionFilter || "");
        setReminderOnly(Boolean(saved.reminderOnly));
        setShowAdvancedFilters(Boolean(saved.showAdvancedFilters));
        setShowClosedOrNonTarget(Boolean(saved.showClosedOrNonTarget));
        setShowExistingCustomers(Boolean(saved.showExistingCustomers));
        setShowOutsideSalesArea(Boolean(saved.showOutsideSalesArea));
        setShowTemporaryOperations(Boolean(saved.showTemporaryOperations));
        setStatusFilter(saved.statusFilter || "");
        setStoreSignupOnly(Boolean(saved.storeSignupOnly));
        setTableSearch(saved.tableSearch || "");
      }
    } catch {
      // 손상된 브라우저 저장값은 기본 필터로 안전하게 무시합니다.
    }
    setFiltersRestored(true);
    const frame = window.requestAnimationFrame(() => {
      filterStateReadyRef.current = true;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [leadQualityMode]);

  useEffect(() => {
    if (!filterStateReadyRef.current) return;
    try { window.localStorage.setItem(
      `maju:permit-leads:filters:${leadQualityMode}`,
      JSON.stringify({
        actionFilter,
        areaFilter,
        businessHoursFilter,
        excludeExcluded,
        favoriteOnly,
        gradeFilter,
        hasInstagramOnly,
        hasPhoneOnly,
        hasTalktalkOnly,
        hasEmailOnly,
        hasFaxOnly,
        uncontactedOnly,
        kakaoMatchFilter,
        industryFilter,
        openDateEnd,
        openDateFilterMode,
        openDateMonth,
        openDateStart,
        openDateYear,
        periodFilter,
        regionFilter,
        reminderOnly,
        showAdvancedFilters,
        showClosedOrNonTarget,
        showExistingCustomers,
        showOutsideSalesArea,
        showTemporaryOperations,
        statusFilter,
        storeSignupOnly,
        tableSearch
      })
    ); } catch { /* 저장 공간이 막힌 브라우저는 저장 없이 그대로 */ }
  }, [actionFilter, areaFilter, businessHoursFilter, excludeExcluded, favoriteOnly, gradeFilter, hasEmailOnly, hasFaxOnly, hasInstagramOnly, hasPhoneOnly, hasTalktalkOnly, industryFilter, kakaoMatchFilter, leadQualityMode, openDateEnd, openDateFilterMode, openDateMonth, openDateStart, openDateYear, periodFilter, regionFilter, reminderOnly, showAdvancedFilters, showClosedOrNonTarget, showExistingCustomers, showOutsideSalesArea, showTemporaryOperations, statusFilter, storeSignupOnly, tableSearch, uncontactedOnly]);

  const geocodableStores = useMemo(() => stores.filter((store) => store.address?.trim()), [stores]);
  // quoteDraftRevision은 localStorage 변경 이벤트를 React 메모 갱신으로 연결하는 의도적인 트리거입니다.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const quoteDrafts = useMemo(() => readLocalJson<Record<string, QuoteDraft>>(localStoreKeys.quoteDrafts, {}), [quoteDraftRevision]);

  useEffect(() => {
    const refreshQuoteDrafts = () => setQuoteDraftRevision((value) => value + 1);
    window.addEventListener(QUOTE_DRAFT_UPDATED_EVENT, refreshQuoteDrafts);
    return () => window.removeEventListener(QUOTE_DRAFT_UPDATED_EVENT, refreshQuoteDrafts);
  }, []);

  const loadLeads = useCallback(() => {
    const requestSeq = ++leadRequestSeqRef.current;
    setLoadState((current) => (current === "ready" ? current : "loading"));
    setRefreshingLeads(true);
    const params = new URLSearchParams();
    if (periodFilter !== "all") params.set("period", periodFilter);
    industryFilter.forEach((industry) => params.append("industry", industry));
    // 12/15 대표 "지역구 필터가 안 된다": 받아 둔 3000곳 안에서만 걸렀다 → 서버에서 그 지역 전체를 받는다.
    if (regionFilter) params.append("region", regionFilter);
    if (actionFilter && !["오늘 문자", "오늘 DM"].includes(actionFilter)) params.set("action", actionFilter);
    if (statusFilter && statusFilter !== QUOTE_FOLLOW_UP_STATUS_FILTER) params.set("status", statusFilter);
    if (gradeFilter) params.set("grade", gradeFilter);
    if (hasPhoneOnly) params.set("hasPhone", "true");
    if (!excludeExcluded) params.set("excludeExcluded", "false");
    if (showOutsideSalesArea) params.set("includeOutsideSalesArea", "true");
    if (showExistingCustomers) params.set("includeExistingCustomers", "true");
    if (showTemporaryOperations) params.set("includeTemporaryOperations", "true");
    if (initialLeadId) params.set("leadId", initialLeadId);
    if (targetType === "distributor") params.set("targetType", "distributor");
    params.set("workflow", workflowTab);
    if (serverSearch) params.set("q", serverSearch);

    const contactChannel: LeadContactFilterChannel | undefined = hasPhoneOnly
      ? "sms"
      : hasInstagramOnly
        ? "instagram"
        : hasTalktalkOnly
          ? "talktalk"
          : hasEmailOnly
            ? "email"
            : hasFaxOnly
              ? "fax"
              : undefined;
    if (contactChannel) {
      params.set("contactChannel", contactChannel);
      params.set("pageSize", "50");
    }

    // 서버가 막 깨어날 때(배포 직후·한동안 안 쓴 뒤) 첫 요청은 10초 제한에 걸리기도 한다 → 한 번만 다시 부른다.
    const fetchLeadPage = async (page: number) => {
      const pageParams = new URLSearchParams(params);
      if (contactChannel) pageParams.set("page", String(page));
      const url = withPermitLeadCompanyQuery(`/api/leads/permits?${pageParams.toString()}`);
      for (let attempt = 0; ; attempt += 1) {
        try {
          const response = await fetchWithTimeout(url, { cache: "no-store" }, 12000);
          if (response.ok) return response.json();
          if (response.status < 500 || attempt >= 1) throw new Error("리드를 불러오지 못했습니다.");
        } catch (error) {
          if (attempt >= 1 || requestSeq !== leadRequestSeqRef.current) throw error;
        }
      }
    };

    const fetchCompanyWideLeads = async () => {
      const first = await fetchLeadPage(1);
      if (!contactChannel) return first;
      const total = Number(first?.total) || 0;
      const allLeads = Array.isArray(first?.leads) ? [...first.leads] : [];
      const totalPages = Math.ceil(total / 50);
      for (let page = 2; page <= totalPages; page += 1) {
        const payload = await fetchLeadPage(page);
        if (Array.isArray(payload?.leads)) allLeads.push(...payload.leads);
      }
      return { ...first, leads: allLeads, page: 1, pageSize: 50, total };
    };

    void fetchCompanyWideLeads()
      .then((payload) => {
        if (requestSeq !== leadRequestSeqRef.current) return; // 뒤에 보낸 요청이 있으면 이 결과는 버린다.
        if (!payload) {
          setLoadState("error");
          return;
        }
        const nextLeads = Array.isArray(payload.leads) ? payload.leads : [];
        setLeads(nextLeads);
        setLeadServerTotal(Number(payload.total) || nextLeads.length);
        if (initialLeadId) setSelectedLead(nextLeads.find((lead: PermitLeadItem) => lead.id === initialLeadId) || null);
        setQueues(payload.queues || null);
        setDocumentEntry(payload.documentEntry || { canCreateQuote: false, canCreateSheet: false });
        setSalesRegionsConfigured(payload.salesRegionsConfigured !== false);
        setDistributorSales(payload.distributorSales === true);
        setLoadState("ready");
      })
      .catch(() => { if (requestSeq === leadRequestSeqRef.current) setLoadState("error"); })
      .finally(() => { if (requestSeq === leadRequestSeqRef.current) setRefreshingLeads(false); });
  }, [serverSearch, regionFilter, periodFilter, industryFilter, actionFilter, statusFilter, gradeFilter, hasEmailOnly, hasFaxOnly, hasInstagramOnly, hasPhoneOnly, hasTalktalkOnly, excludeExcluded, initialLeadId, showExistingCustomers, showOutsideSalesArea, showTemporaryOperations, targetType, workflowTab]);

  useEffect(() => {
    const term = normalizeLeadServerSearch(tableSearch);
    // 검색어를 지우면 바로 원래 목록으로, 범위 밖이 있을 때만 0.4초 뒤 서버 검색.
    if (!term) { setServerSearch(""); return; }
    if (!serverSearch && !shouldUseLeadServerSearch(term, leads.length, leadServerTotal)) return;
    const timer = window.setTimeout(() => setServerSearch(term), 400);
    return () => window.clearTimeout(timer);
  }, [leadServerTotal, leads.length, serverSearch, tableSearch]);

  useEffect(() => {
    if (!filtersRestored) return;
    loadLeads();
  }, [filtersRestored, loadLeads]);

  useEffect(() => {
    if (detailMode === "page" || selectedLead || typeof window === "undefined") return;
    const leadId = new URLSearchParams(window.location.search).get("lead");
    if (!leadId) return;
    const restoredLead = leads.find((lead) => lead.id === leadId);
    if (restoredLead) setSelectedLead(restoredLead);
  }, [detailMode, leads, selectedLead]);

  useEffect(() => {
    if (loadState !== "ready") return;
    fetchWithTimeout(withPermitLeadCompanyQuery("/api/leads/permits/sources"), { cache: "no-store" }, 12000)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (payload) setSourceStatus(payload);
      })
      .catch(() => null);
  }, [loadState]);

  const loadKeywordSearchRegions = useCallback(() => {
    fetchWithTimeout(withPermitLeadCompanyQuery("/api/leads/permits/keyword-search-regions"), { cache: "no-store" }, 12000)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (payload?.regions) setKeywordSearchRegions(payload.regions);
      })
      .catch(() => null);
  }, []);

  useEffect(() => {
    if (loadState !== "ready") return;
    loadKeywordSearchRegions();
  }, [loadKeywordSearchRegions, loadState]);

  async function handleAddKeywordSearchRegion() {
    if (!newRegionLabel.trim()) return;
    setRegionBusy(true);
    setRegionMessage("");
    try {
      const response = await fetchWithTimeout(
        withPermitLeadCompanyQuery("/api/leads/permits/keyword-search-regions"),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ label: newRegionLabel })
        },
        12000
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setRegionMessage(payload?.message || "지역 추가에 실패했습니다.");
        return;
      }
      setNewRegionLabel("");
      loadKeywordSearchRegions();
    } catch (error) {
      setRegionMessage(error instanceof Error ? error.message : "네트워크 오류로 지역을 추가하지 못했습니다.");
    } finally {
      setRegionBusy(false);
    }
  }

  async function handleRemoveKeywordSearchRegion(regionId: string) {
    setRegionBusy(true);
    setRegionMessage("");
    try {
      // 2026-08-31 에러 처리 감사 대응: 응답 상태를 확인하지 않고 바로 화면 목록에서 지웠던
      // 탓에, 서버가 삭제에 실패해도 화면은 이미 삭제된 것처럼 보였습니다.
      const response = await fetchWithTimeout(
        withPermitLeadCompanyQuery(`/api/leads/permits/keyword-search-regions?id=${encodeURIComponent(regionId)}`),
        {
          method: "DELETE"
        },
        12000
      );
      if (!response.ok) {
        setRegionMessage("지역 삭제에 실패했습니다. 다시 시도해주세요.");
        return;
      }
      setKeywordSearchRegions((current) => current.filter((region) => region.id !== regionId));
    } catch {
      setRegionMessage("네트워크 오류로 지역을 삭제하지 못했습니다.");
    } finally {
      setRegionBusy(false);
    }
  }

  // "영업리드 추가 탐색" 수동 버튼 — 등록 거래처 반경 + 위 지정 지역을 기준점으로 카카오 로컬
  // 키워드 검색을 돌려, 개업일자와 무관하게 이미 운영 중인 매장을 리드로 채워 넣습니다.
  async function handleKeywordLeadSweep() {
    setKeywordSweepBusy(true);
    setKeywordSweepResult(null);
    setKeywordSweepWarning("");
    try {
      const response = await fetchWithTimeout(
        withPermitLeadCompanyQuery("/api/leads/permits/keyword-search"),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" }
        },
        25000
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setKeywordSweepWarning(payload?.message || "영업리드 탐색에 실패했습니다.");
        return;
      }
      setKeywordSweepResult(payload);
      loadLeads();
    } catch (error) {
      setKeywordSweepWarning(error instanceof Error ? error.message : "네트워크 오류로 영업리드 탐색을 실행하지 못했습니다.");
    } finally {
      setKeywordSweepBusy(false);
    }
  }

  const industryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    leads.forEach((lead) => {
      if (!lead.industryPrimary) return;
      counts.set(lead.industryPrimary, (counts.get(lead.industryPrimary) || 0) + 1);
    });
    return counts;
  }, [leads]);
  // 업종을 고르면 목록이 그 업종만 남아 다른 업종을 더 고를 수 없던 문제(2026-12-14): 업종을 고르기 전 목록의
  // 건수를 기억해 두고, 표준 업종표와 합쳐 메뉴에 계속 보여 준다.
  const [industryBaseCounts, setIndustryBaseCounts] = useState<Array<[string, number]>>([]);
  useEffect(() => {
    if (industryFilter.length) return;
    setIndustryBaseCounts(Array.from(industryCounts.entries()));
  }, [industryCounts, industryFilter.length]);
  const industryMenuOptions = useMemo(() => {
    const counts = new Map(industryBaseCounts);
    const values = new Set<string>([...Array.from(counts.keys()), ...STANDARD_LEAD_INDUSTRIES, ...industryFilter]);
    return Array.from(values)
      .map((value) => ({ value, count: counts.get(value) }))
      .sort((a, b) => (b.count ?? -1) - (a.count ?? -1) || a.value.localeCompare(b.value, "ko"));
  }, [industryBaseCounts, industryFilter]);
  const openDateOptions = useMemo(() => {
    const yearCounts = new Map<string, number>();
    const monthCounts = new Map<string, number>();
    leads.forEach((lead) => {
      const openDate = getPermitLeadOpenDate(lead);
      if (!openDate) return;
      const year = openDate.slice(0, 4);
      const month = openDate.slice(0, 7);
      yearCounts.set(year, (yearCounts.get(year) || 0) + 1);
      monthCounts.set(month, (monthCounts.get(month) || 0) + 1);
    });
    return {
      months: Array.from(monthCounts.entries())
        .sort((a, b) => b[0].localeCompare(a[0]))
        .map(([value, count]) => ({ count, value })),
      years: Array.from(yearCounts.entries())
        .sort((a, b) => b[0].localeCompare(a[0]))
        .map(([value, count]) => ({ count, value }))
    };
  }, [leads]);
  const openDateCoverageSummary = useMemo(() => {
    const withOpenDate = leads.filter((lead) => getPermitLeadOpenDate(lead)).length;
    return {
      missing: Math.max(0, leads.length - withOpenDate),
      total: leads.length,
      withOpenDate
    };
  }, [leads]);

  const nearbyLeadIds = useMemo(() => new Set((nearbyResult?.leads || []).map((lead) => lead.id)), [nearbyResult]);
  const nearbyDistanceById = useMemo(() => {
    const map = new Map<string, number>();
    (nearbyResult?.leads || []).forEach((lead) => map.set(lead.id, lead.distanceKm));
    return map;
  }, [nearbyResult]);

  const filteredLeads = useMemo(() => {
    const keyword = tableSearch.trim().toLowerCase();
    const normalizedKeyword = normalizeLeadSearchToken(keyword);
    return leads
      .filter((lead) => showClosedOrNonTarget || workflowTab === "closed" || (lead.isActive && lead.isTargetIndustry && !isClosedLead(lead)))
      .filter((lead) => !showNearbyOnly || nearbyLeadIds.has(lead.id))
      .filter((lead) => !favoriteOnly || favorites.favoriteIds.has(lead.id))
      .filter((lead) => getLeadWorkflowTab(lead, favorites.loadedFavoriteIds.has(lead.id)) === workflowTab)
      .filter((lead) => isPermitLeadInOpenDateFilter(lead, openDateFilterMode, openDateYear, openDateMonth, openDateStart, openDateEnd))
      .filter((lead) => !actionFilter || !["오늘 문자", "오늘 DM"].includes(actionFilter) || displayLeadNextAction(lead) === actionFilter)
      .filter((lead) => !regionFilter || getLeadSigunguLabel(lead.address) === regionFilter)
      .filter((lead) => !regionFilter || !dongFilter || lead.administrativeDong === dongFilter)
      .filter((lead) => matchesStoreAreaFilter(lead.storeAreaSqm, areaFilter))
      .filter((lead) => !reminderOnly || Boolean(lead.followUpAt && lead.followUpAt.slice(0, 10) <= kstToday()))
      .filter((lead) => !hasPhoneOnly || isMobilePhoneNumber(lead.phone))
      .filter((lead) => !hasInstagramOnly || Boolean(getLeadInstagramHandle(lead)))
      .filter((lead) => !hasTalktalkOnly || Boolean(getSafeNaverTalktalkUrl(lead.naverTalktalkUrl)))
      .filter((lead) => !hasEmailOnly || Boolean(lead.email))
      .filter((lead) => !hasFaxOnly || Boolean(lead.fax))
      .filter((lead) => !uncontactedOnly || isLeadUncontacted(lead))
      .filter((lead) => !storeSignupOnly || storeSignupStatus?.leads[lead.id] === "signed_up")
      .filter((lead) => {
        if (!kakaoMatchFilter) return true;
        if (kakaoMatchFilter === "matched_no_phone") return Boolean(lead.kakaoMatchMethod && !lead.phone);
        if (kakaoMatchFilter === "needs_confirmation") return lead.kakaoMatchMethod === "name_only" && !lead.kakaoMatchConfirmed;
        return lead.kakaoMatchAttempted === true && !lead.kakaoMatchMethod;
      })
      .filter((lead) => {
        if (!businessHoursFilter) return true;
        const availability = getLeadVisitAvailability(lead.businessHourIntervals || []);
        return businessHoursFilter === "available" ? availability.isVisitAvailableNow : availability.hasBreakToday;
      })
      .filter((lead) => statusFilter !== QUOTE_FOLLOW_UP_STATUS_FILTER || lead.status === "견적 발송" || lead.status === "재연락 예정")
      .filter(
        (lead) =>
          !keyword ||
          [lead.businessName, lead.address, lead.phone, lead.fax, lead.email, lead.naverTalktalkUrl, lead.representativeName, lead.industryPrimary]
            .concat(getLeadInstagramSearchTokens(lead))
            .filter(Boolean)
            .some((value) => {
              const text = String(value).toLowerCase();
              return text.includes(keyword) || (normalizedKeyword && normalizeLeadSearchToken(text).includes(normalizedKeyword));
            })
      );
  }, [dongFilter, actionFilter, leads, tableSearch, showNearbyOnly, nearbyLeadIds, favoriteOnly, favorites.favoriteIds, favorites.loadedFavoriteIds, workflowTab, openDateFilterMode, openDateYear, openDateMonth, openDateStart, openDateEnd, statusFilter, hasEmailOnly, hasFaxOnly, hasInstagramOnly, hasPhoneOnly, hasTalktalkOnly, uncontactedOnly, storeSignupOnly, storeSignupStatus, kakaoMatchFilter, showClosedOrNonTarget, businessHoursFilter, regionFilter, areaFilter, reminderOnly]);
  // 12/28 장애(중앙식자재 "다른 메뉴가 안 눌림"): 예전에는 regionOptions가 regionBaseOptions에 의존하고, 지역 필터가 없을 때
  // 그 값을 다시 regionBaseOptions에 넣어 렌더가 1초에 50번씩 무한 반복 → 메뉴 이동(전환)이 끝나지 못했다.
  // 목록에서 센 지역(leadRegionOptions)은 leads만 보고, 기억해 둔 값은 지역을 고른 동안에만 쓴다.
  const leadRegionOptions = useMemo(() => {
    const counts = new Map<string, number>();
    leads.forEach((lead) => { const label = getLeadSigunguLabel(lead.address); if (label) counts.set(label, (counts.get(label) || 0) + 1); });
    return Array.from(counts.entries()).sort((left, right) => right[1] - left[1]);
  }, [leads]);
  // 지역을 고르면 목록이 그 지역만 남으므로, 고르기 전 목록의 지역을 기억해 메뉴에 계속 보여 준다.
  const regionOptions = regionFilter && regionBaseOptions.length ? regionBaseOptions : leadRegionOptions;
  useEffect(() => { if (!regionFilter) setRegionBaseOptions(leadRegionOptions); }, [regionFilter, leadRegionOptions]);
  const dongOptions = useMemo(() => {
    if (!regionFilter) return [] as Array<[string, number]>;
    const counts = new Map<string, number>();
    leads.forEach((lead) => { if (lead.administrativeDong && getLeadSigunguLabel(lead.address) === regionFilter) counts.set(lead.administrativeDong, (counts.get(lead.administrativeDong) || 0) + 1); });
    return Array.from(counts.entries()).sort((left, right) => right[1] - left[1]);
  }, [leads, regionFilter]);
  useEffect(() => { setDongFilter(""); }, [regionFilter]);

  // "영업리드(키워드 검색량순)"로 바꾸면 지금 화면에 보이는 리드 중 아직 점수가 없는 것만 조회합니다
  // (전체 리드를 한 번에 조회하지 않아 API 호출을 아낍니다). 이미 값이 있으면(캐시 또는 리드 자체의
  // keywordVolume) 다시 조회하지 않습니다.
  useEffect(() => {
    if (leadQualityMode !== "keyword") return;
    const targetIds = filteredLeads
      .filter((lead) => typeof keywordVolumeScores[lead.id] !== "number" && !lead.keywordVolume)
      .slice(0, 60)
      .map((lead) => lead.id);
    if (!targetIds.length) return;

    setKeywordVolumeLoading(true);
    fetchWithTimeout(
      withPermitLeadCompanyQuery("/api/leads/permits/keyword-volume"),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: targetIds })
      },
      20000
    )
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (!payload) return;
        if (payload.configured === false) setKeywordVolumeConfigured(false);
        if (payload.scores) setKeywordVolumeScores((current) => ({ ...current, ...payload.scores }));
      })
      .catch(() => null)
      .finally(() => setKeywordVolumeLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leadQualityMode, filteredLeads]);

  function keywordVolumeOf(lead: PermitLeadItem): number {
    return keywordVolumeScores[lead.id] ?? lead.keywordVolume ?? 0;
  }

  // "영업리드"는 검색량만이 아니라 "영업이 잘되는지·리뷰가 좋은지"까지 함께 봐야 한다는 피드백
  // (2026-08-24)을 반영한 정렬 지표입니다. lib/store.ts의 computePermitLeadScoreBreakdown과 같은
  // 가중치를 써서(검색량 최대 15점 + 평점 최대 8점 + 리뷰수 최대 7점, 로그 스케일) 화면에 뜨는
  // 숫자와 저장되는 등급 점수가 서로 어긋나지 않게 합니다.
  // "왜 이 리드를 추천하는지"를 짧은 태그로 보여줍니다(2026-08-24 피드백: "거래 성사 확률이 높은
  // 곳을 추천해야 한다" — 등급 알파벳만으로는 담당자가 이유를 알 수 없어서 추가). route_fit_score/
  // industry_fit_score는 refreshPermitLeadRecommendationScores가 채운 값을 그대로 읽고, 업종 일치
  // 여부는 추천 갱신 때 score_breakdown에 저장한 신호를 우선 사용하고, 방금 갱신한 응답값은
  // 구버전 데이터가 다시 저장되기 전까지의 호환용 fallback으로만 사용합니다.
  function businessAttractivenessOf(lead: PermitLeadItem): number {
    const keywordPoints = Math.min(15, Math.round(keywordVolumeOf(lead) / 5));
    const ratingPoints = lead.rating ? Math.round((Math.min(lead.rating, 5) / 5) * 8) : 0;
    const reviewCountPoints = lead.reviewCount ? Math.min(7, Math.round(Math.log10(lead.reviewCount + 1) * 3)) : 0;
    return keywordPoints + ratingPoints + reviewCountPoints;
  }

  // 2026-09-01 피드백: "거래처 업종 등급 안정도 인스타 전화 리뷰 다음 액션 상태의 헤더들을 누르면
  // 내림차순,오름차순으로 표시하도록해" — 표 헤더를 눌러 직접 정렬할 수 있게 합니다. 사용자가 헤더를
  // 누르면(tableSortKey가 채워지면) 그 정렬이 "영업리드(검색량순)" 기본 정렬보다 우선합니다.
  const tableSortedLeads = useMemo(() => {
    if (!tableSortKey) return null;
    const decorated = filteredLeads.map((lead) => ({ lead }));
    decorated.sort((a, b) => {
      let diff = 0;
      if (tableSortKey === "businessName") diff = a.lead.businessName.localeCompare(b.lead.businessName, "ko");
      else if (tableSortKey === "industryPrimary") diff = (a.lead.industryPrimary || "").localeCompare(b.lead.industryPrimary || "", "ko");
      else if (tableSortKey === "grade") diff = (PERMIT_GRADE_SORT_WEIGHT[a.lead.grade || ""] || 0) - (PERMIT_GRADE_SORT_WEIGHT[b.lead.grade || ""] || 0);
      else if (tableSortKey === "priority") diff = compareLeadListDefault(a.lead, b.lead);
      else if (tableSortKey === "instagram") diff = (getLeadInstagramHandle(a.lead) ? 1 : 0) - (getLeadInstagramHandle(b.lead) ? 1 : 0);
      else if (tableSortKey === "phone") diff = (isMobilePhoneNumber(a.lead.phone) ? 1 : 0) - (isMobilePhoneNumber(b.lead.phone) ? 1 : 0);
      else if (tableSortKey === "review") diff = (a.lead.rating || 0) - (b.lead.rating || 0) || (a.lead.reviewCount || 0) - (b.lead.reviewCount || 0);
      else if (tableSortKey === "nextAction") diff = displayLeadNextAction(a.lead).localeCompare(displayLeadNextAction(b.lead), "ko");
      else if (tableSortKey === "openDate") diff = (getPermitLeadOpenDate(a.lead) || "").localeCompare(getPermitLeadOpenDate(b.lead) || "", "ko");
      else if (tableSortKey === "status") diff = (a.lead.status || "").localeCompare(b.lead.status || "", "ko");
      return tableSortDirection === "asc" ? diff : -diff;
    });
    return decorated.map((item) => item.lead);
  }, [filteredLeads, tableSortKey, tableSortDirection]);

  // 탭 숫자: 지금 받아 온 리드 기준. 진행 중·끝난 리드 화면은 그 탭 리드만 받아 오므로 그 탭 숫자만 보인다.
  const workflowTabCounts = useMemo(() => {
    const counts: Partial<Record<LeadWorkflowTab, number>> = {};
    for (const lead of leads) {
      if (workflowTab !== "closed" && !(lead.isActive && lead.isTargetIndustry && !isClosedLead(lead))) continue;
      const tab = getLeadWorkflowTab(lead, favorites.loadedFavoriteIds.has(lead.id));
      counts[tab] = (counts[tab] || 0) + 1;
    }
    if (workflowTab === "active" || workflowTab === "closed") return { [workflowTab]: counts[workflowTab] || 0 } as Partial<Record<LeadWorkflowTab, number>>;
    delete counts.closed;
    return counts;
  }, [favorites.loadedFavoriteIds, leads, workflowTab]);

  const sortedLeads = useMemo(() => {
    if (tableSortedLeads) return tableSortedLeads;
    if (workflowTab === "active") {
      return [...filteredLeads].sort((a, b) => compareActiveLeads(
        { followUpAt: a.followUpAt, starred: favorites.loadedFavoriteIds.has(a.id) },
        { followUpAt: b.followUpAt, starred: favorites.loadedFavoriteIds.has(b.id) }
      ) || compareLeadListDefault(a, b));
    }
    return [...filteredLeads].sort(compareLeadListDefault);
  }, [favorites.loadedFavoriteIds, filteredLeads, tableSortedLeads, workflowTab]);
  const leadTotalPages = Math.max(1, Math.ceil(sortedLeads.length / leadPageSize));
  const pagedLeads = useMemo(() => {
    const start = (leadPage - 1) * leadPageSize;
    return sortedLeads.slice(start, start + leadPageSize);
  }, [leadPage, leadPageSize, sortedLeads]);
  const leadPageStart = sortedLeads.length ? (leadPage - 1) * leadPageSize + 1 : 0;
  const leadPageEnd = Math.min(sortedLeads.length, leadPage * leadPageSize);
  const selectedLeads = useMemo(() => {
    const selected = new Set(selectedLeadIds);
    return sortedLeads.filter((lead) => selected.has(lead.id));
  }, [selectedLeadIds, sortedLeads]);
  const selectedLeadSummary = useMemo(
    () => ({
      instagram: selectedLeads.filter((lead) => getLeadInstagramHandle(lead)).length,
      phone: selectedLeads.filter((lead) => lead.phone).length,
      quoteRequested: selectedLeads.filter((lead) => lead.status === "견적 요청" || lead.status === "견적 발송").length
    }),
    [selectedLeads]
  );
  const allVisibleSelected = Boolean(pagedLeads.length && pagedLeads.every((lead) => selectedLeadIds.includes(lead.id)));
  const selectedLeadNavigation = useMemo(
    () => getAdjacentLeadIds(sortedLeads.map((lead) => lead.id), selectedLead?.id || ""),
    [selectedLead?.id, sortedLeads]
  );

  useEffect(() => {
    setLeadPage((current) => Math.min(Math.max(current, 1), leadTotalPages));
  }, [leadTotalPages]);

  useEffect(() => {
    setLeadPage(1);
  }, [
    actionFilter,
    areaFilter,
    excludeExcluded,
    favoriteOnly,
    gradeFilter,
    hasInstagramOnly,
    hasPhoneOnly,
    industryFilter,
    leadPageSize,
    leadQualityMode,
    openDateEnd,
    openDateFilterMode,
    openDateMonth,
    openDateStart,
    openDateYear,
    periodFilter,
    regionFilter,
    showExistingCustomers,
    showTemporaryOperations,
    showNearbyOnly,
    statusFilter,
    storeSignupOnly,
    tableSearch
  ]);

  useEffect(() => {
    const visibleIds = new Set(sortedLeads.map((lead) => lead.id));
    // 바뀐 게 없으면 같은 배열을 돌려줘 다시 그리지 않는다(무한 렌더 방지).
    setSelectedLeadIds((current) => { const next = current.filter((id) => visibleIds.has(id)); return next.length === current.length ? current : next; });
  }, [sortedLeads]);

  // 새 페이지에서 상세를 열었다 돌아오면 목록이 다시 만들어지므로 현재 회사의 선택만 복원합니다.
  useEffect(() => {
    if (loadState !== "ready" || selectionRestored || !selectionStorageKey) return;
    try {
      const saved = JSON.parse(window.sessionStorage.getItem(selectionStorageKey) || "[]") as unknown;
      const visibleIds = new Set(sortedLeads.map((lead) => lead.id));
      if (Array.isArray(saved)) {
        setSelectedLeadIds(saved.filter((id): id is string => typeof id === "string" && visibleIds.has(id)));
      }
    } catch {
      // 손상된 세션 값은 선택 없음으로 취급합니다.
    }
    setSelectionRestored(true);
  }, [loadState, selectionRestored, selectionStorageKey, sortedLeads]);

  useEffect(() => {
    if (!selectionRestored || !selectionStorageKey) return;
    try {
      window.sessionStorage.setItem(selectionStorageKey, JSON.stringify(selectedLeadIds));
    } catch {
      // 저장소가 차단되어도 현재 화면의 선택은 그대로 사용할 수 있습니다.
    }
  }, [selectedLeadIds, selectionRestored, selectionStorageKey]);

  useEffect(() => {
    if (!selectedLeadIds.length) setBulkNextActionDate("");
  }, [selectedLeadIds.length]);

  useEffect(() => {
    if (openDateFilterMode === "year" && !openDateYear && openDateOptions.years[0]) setOpenDateYear(openDateOptions.years[0].value);
    if (openDateFilterMode === "month" && !openDateMonth && openDateOptions.months[0]) setOpenDateMonth(openDateOptions.months[0].value);
  }, [openDateFilterMode, openDateYear, openDateMonth, openDateOptions.months, openDateOptions.years]);

  useEffect(() => {
    if (openDateFilterMode !== "custom" || !openDateStart || !openDateEnd || openDateStart <= openDateEnd) return;
    setOpenDateEnd(openDateStart);
  }, [openDateFilterMode, openDateStart, openDateEnd]);

  const visibleLeadSummary = useMemo(
    () => ({
      call: filteredLeads.filter((lead) => displayLeadNextAction(lead) === "오늘 문자").length,
      dm: filteredLeads.filter((lead) => displayLeadNextAction(lead) === "오늘 DM").length,
      phone: filteredLeads.filter((lead) => lead.phone).length,
      instagram: filteredLeads.filter((lead) => getLeadInstagramHandle(lead)).length,
      enrichment: filteredLeads.filter((lead) => lead.nextAction === "정보 보강").length,
      followup: filteredLeads.filter((lead) => lead.status === "견적 발송" || lead.status === "재연락 예정").length,
      total: filteredLeads.length
    }),
    [filteredLeads]
  );
  const openDateFilterLabel = useMemo(
    () => formatLeadOpenDateFilterLabel(openDateFilterMode, openDateYear, openDateMonth, openDateStart, openDateEnd),
    [openDateFilterMode, openDateYear, openDateMonth, openDateStart, openDateEnd]
  );
  const hasActiveLeadFilters = Boolean(
    periodFilter !== "all" ||
      openDateFilterMode !== "all" ||
      industryFilter.length > 0 ||
      actionFilter ||
      statusFilter ||
      gradeFilter ||
      hasPhoneOnly ||
      hasInstagramOnly ||
      hasTalktalkOnly ||
      hasEmailOnly ||
      hasFaxOnly ||
      uncontactedOnly ||
      kakaoMatchFilter ||
      !excludeExcluded ||
      showExistingCustomers ||
      showTemporaryOperations ||
      showNearbyOnly ||
      tableSearch ||
      regionFilter ||
      hasStoreAreaFilter(areaFilter) ||
      reminderOnly ||
      businessHoursFilter ||
      showOutsideSalesArea ||
      showClosedOrNonTarget
  );

  const openDateChoice = openDateFilterMode === "month" ? `month:${openDateMonth}`
    : openDateFilterMode === "year" ? `year:${openDateYear}`
    : openDateFilterMode !== "all" ? openDateFilterMode
    : periodFilter !== "all" ? `period:${periodFilter}` : "all";
  const advancedFilterCount = [hasTalktalkOnly, hasEmailOnly, hasFaxOnly, Boolean(kakaoMatchFilter), Boolean(actionFilter), Boolean(gradeFilter && gradeFilter !== "A"), showOutsideSalesArea, showExistingCustomers, !excludeExcluded, showTemporaryOperations, showClosedOrNonTarget].filter(Boolean).length;

  function clearLeadFilters() {
    setPeriodFilter("all");
    setOpenDateFilterMode("all");
    setOpenDateYear("");
    setOpenDateMonth("");
    setOpenDateStart("");
    setOpenDateEnd("");
    setIndustryFilter([]);
    setActionFilter("");
    setStatusFilter("");
    setGradeFilter("");
    setHasPhoneOnly(false);
    setHasInstagramOnly(false);
    setHasTalktalkOnly(false);
    setHasEmailOnly(false);
    setHasFaxOnly(false);
    setUncontactedOnly(false);
    setKakaoMatchFilter("");
    setExcludeExcluded(true);
    setShowExistingCustomers(false);
    setShowTemporaryOperations(false);
    setShowNearbyOnly(false);
    setTableSearch("");
    setRegionFilter("");
    setAreaFilter({});
    setReminderOnly(false);
    setBusinessHoursFilter("");
    setShowOutsideSalesArea(false);
    setShowClosedOrNonTarget(false);
  }

  /** 11/4: 기간·월·연도·미확인·직접 입력을 '인허가일' 선택 하나로 합쳤습니다. */
  function applyOpenDateChoice(value: string) {
    const [kind, rest = ""] = value.split(":");
    setPeriodFilter(kind === "period" ? (rest as PermitLeadPeriod) : "all");
    if (kind === "period" || kind === "all") { setOpenDateFilterMode("all"); return; }
    if (kind === "month") { setOpenDateFilterMode("month"); setOpenDateMonth(rest); return; }
    if (kind === "year") { setOpenDateFilterMode("year"); setOpenDateYear(rest); return; }
    setOpenDateFilterMode(kind as LeadOpenDateFilterMode);
  }
  function toggleActionChip(action: string) {
    setStatusFilter("");
    setActionFilter((value) => (value === action ? "" : action));
  }
  function toggleStatusChip(status: string) {
    setActionFilter("");
    setStatusFilter((value) => (value === status ? "" : status));
  }

  function toggleLeadSelection(leadId: string) {
    setBulkMessage("");
    setSelectedLeadIds((current) => (current.includes(leadId) ? current.filter((id) => id !== leadId) : [...current, leadId]));
  }

  function toggleAllVisibleLeads() {
    setBulkMessage("");
    setSelectedLeadIds((current) => {
      const visibleIds = pagedLeads.map((lead) => lead.id);
      if (!visibleIds.length) return [];
      if (visibleIds.every((id) => current.includes(id))) return current.filter((id) => !visibleIds.includes(id));
      return Array.from(new Set([...current, ...visibleIds]));
    });
  }

  async function copySelectedLeadOutboundList() {
    if (!selectedLeads.length) return;
    const text = selectedLeads
      .map((lead, index) => {
        const handle = getLeadInstagramHandle(lead);
        return [
          `${index + 1}. ${lead.businessName}`,
          `업종: ${lead.industryPrimary || "미분류"}`,
          `전화: ${lead.phone || "미확인"}`,
          `인스타: ${handle || "검색 필요"}`,
          `주소: ${lead.address || "확인 필요"}`,
          `다음 액션: ${lead.nextAction || "상세 확인"}`
        ].join("\n");
      })
      .join("\n\n");
    setBulkMessage((await copyText(text)) ? `${selectedLeads.length.toLocaleString()}곳 영업 리스트를 복사했습니다.` : "복사 권한이 없어 브라우저에서 클립보드를 사용할 수 없습니다.");
  }

  async function copySelectedLeadContactList(type: "instagram" | "phone") {
    if (!selectedLeads.length) return;
    const values = selectedLeads
      .map((lead) => (type === "phone" ? lead.phone : getLeadInstagramHandle(lead)))
      .filter(Boolean);
    if (!values.length) {
      setBulkMessage(type === "phone" ? "선택한 리드에 복사할 전화번호가 없습니다." : "선택한 리드에 복사할 인스타 ID가 없습니다.");
      return;
    }

    setBulkMessage((await copyText(values.join("\n"))) ? `${values.length.toLocaleString()}개 ${type === "phone" ? "전화번호" : "인스타 ID"}를 복사했습니다.` : "복사 권한이 없어 브라우저에서 클립보드를 사용할 수 없습니다.");
  }

  async function copySelectedLeadDmScripts() {
    if (!selectedLeads.length) return;
    const text = selectedLeads
      .map((lead, index) => {
        const handle = getLeadInstagramHandle(lead);
        return [`${index + 1}. ${lead.businessName}${handle ? ` (${handle})` : ""}`, buildLeadDmScript(lead)].join("\n");
      })
      .join("\n\n---\n\n");
    setBulkMessage((await copyText(text)) ? `${selectedLeads.length.toLocaleString()}곳 DM 문안을 복사했습니다.` : "복사 권한이 없어 브라우저에서 클립보드를 사용할 수 없습니다.");
  }

  function downloadSelectedLeadCsv() {
    if (!selectedLeads.length) return;
    const headers = ["상호명", "업종", "전화", "인스타", "주소", "상태", "다음 액션", "개시일"];
    const rows = selectedLeads.map((lead) => [
      lead.businessName,
      lead.industryPrimary || "",
      lead.phone || "",
      getLeadInstagramHandle(lead) || "",
      lead.address || "",
      lead.status || "",
      lead.nextAction || "",
      getPermitLeadOpenDate(lead) || ""
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `maju-selected-leads-${kstToday()}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setBulkMessage(`${selectedLeads.length.toLocaleString()}곳 선택 리드 CSV를 다운로드했습니다.`);
  }

  async function recordSelectedLeadActions(actionType: PermitLeadActionKind, result: string, busyKey: BulkLeadActionBusy = actionType) {
    if (!selectedLeads.length || bulkActionBusy) return;
    const targets = selectedLeads.slice(0, 100);
    setBulkActionBusy(busyKey);
    setBulkMessage("");
    let successCount = 0;
    let failCount = 0;
    const statusById = new Map<string, string>();

    for (const lead of targets) {
      try {
        const response = await fetchWithTimeout(
          withPermitLeadCompanyQuery(`/api/leads/permits/${lead.id}/action`),
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              actionType,
              memo: [`일괄 처리: ${result}`, bulkNextActionDate ? `다음 액션일: ${bulkNextActionDate}` : ""].filter(Boolean).join("\n"),
              result
            })
          },
          12000
        );
        const payload = (await response.json().catch(() => null)) as { message?: string; status?: string } | null;
        if (!response.ok) {
          failCount += 1;
          continue;
        }
        successCount += 1;
        if (payload?.status) statusById.set(lead.id, payload.status);
      } catch {
        failCount += 1;
      }
    }

    if (statusById.size) {
      setLeads((current) => current.map((lead) => (statusById.has(lead.id) ? { ...lead, status: statusById.get(lead.id) || lead.status } : lead)));
      setSelectedLead((current) => (current && statusById.has(current.id) ? { ...current, status: statusById.get(current.id) || current.status } : current));
    }

    const skippedCount = selectedLeads.length - targets.length;
    setBulkMessage(
      [
        successCount ? `${successCount.toLocaleString()}곳 ${result} 이력을 저장했습니다.` : "",
        failCount ? `${failCount.toLocaleString()}곳은 저장하지 못했습니다.` : "",
        skippedCount ? `한 번에 최대 100곳까지만 처리했습니다.` : ""
      ]
        .filter(Boolean)
        .join(" ")
    );
    if (successCount && !failCount && !skippedCount) {
      setSelectedLeadIds([]);
      if (busyKey === "quoteFollowUp") setBulkNextActionDate("");
    }
    setBulkActionBusy("");
    void loadLeads();
  }

  function focusLeadQueue(action: string, queueLeads: PermitLeadItem[]) {
    setShowNearbyOnly(false);
    setTableSearch("");
    setActionFilter(action);
    setStatusFilter("");
    if (queueLeads[0]) {
      setSelectedLeadIntent(action === "오늘 문자" ? "call" : action === "오늘 DM" ? "dm" : action === "정보 보강" ? "info" : "");
      setSelectedLead(queueLeads[0]);
    }
  }

  function focusLeadStatus(status: string, queueLeads: PermitLeadItem[]) {
    setShowNearbyOnly(false);
    setTableSearch("");
    setActionFilter("");
    setStatusFilter(status);
    if (queueLeads[0]) {
      setSelectedLeadIntent(status === QUOTE_FOLLOW_UP_STATUS_FILTER || status === "견적 발송" || status === "재연락 예정" ? "followup" : "");
      setSelectedLead(queueLeads[0]);
    }
  }

  function focusQuoteFollowUps(queueLeads: PermitLeadItem[]) {
    setShowNearbyOnly(false);
    setTableSearch("");
    setActionFilter("");
    setStatusFilter(QUOTE_FOLLOW_UP_STATUS_FILTER);
    if (queueLeads[0]) {
      setSelectedLeadIntent("followup");
      setSelectedLead(queueLeads[0]);
    }
  }



  async function handleFileUpload(file: File) {
    setUploadBusy(true);
    setUploadResult(null);
    setUploadWarning("");
    try {
      const { rows, unmatchedHeaders } = await parsePermitExcelFile(file);
      if (!rows.length) {
        setUploadWarning("인식 가능한 행이 없습니다. '사업장명' 컬럼이 있는 파일인지 확인하세요.");
        return;
      }
      const response = await fetchWithTimeout(
        withPermitLeadCompanyQuery("/api/leads/permits"),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rows })
        },
        20000
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setUploadWarning(payload?.message || "업로드에 실패했습니다.");
        return;
      }
      setUploadResult(payload);
      if (unmatchedHeaders.length) setUploadWarning(`인식하지 못한 컬럼(무시됨): ${unmatchedHeaders.join(", ")}`);
      loadLeads();
    } catch (error) {
      setUploadWarning(error instanceof Error ? error.message : "파일을 읽지 못했습니다.");
    } finally {
      setUploadBusy(false);
    }
  }

  // 행정안전부 음식점 자동 수집: 회사 영업 지역의 시군구별 최신 1페이지를 먼저 확인하고, 시간
  // 예산 안에 끝나지 않은 지역만 저장된 커서부터 다음 실행에서 이어갑니다.
  async function runGovAutoSync(startPage?: number): Promise<GovSyncResult | null> {
    setGovSyncBusy(true);
    setGovSyncWarning("");
    try {
      const response = await fetchWithTimeout(
        withPermitLeadCompanyQuery("/api/leads/permits/gov-sync"),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(startPage ? { days: 14, startPage } : { days: 14 })
        },
        // 2026-09-07 실측(라이브 검증): 25초는 서버 쪽 20초 스캔 예산 + 적재(ingest) + 네트워크
        // 왕복을 감당하기에 너무 타이트해서 "요청이 25초 안에 응답하지 않았습니다" 오류로 라운드가
        // 통째로 날아가는 게 실제로 재현됐습니다(서버는 정상 응답 중이었는데 클라이언트가 먼저
        // 포기). Vercel 함수 자체 한도(maxDuration=60)에 가깝게, 그러나 넘지 않게 55초로 늘립니다.
        55000
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        // 2026-09-07 피드백("자동 수집에 실패했습니다" 원인 확인 요청): payload가 비어있으면
        // 서버가 우리 라우트의 JSON 응답이 아니라 플랫폼 자체 에러 페이지(대개 함수 실행 시간
        // 초과)를 내려줬다는 뜻입니다 — 상태 코드라도 같이 보여줘 다음에 같은 일이 생기면 원인을
        // 더 빨리 좁힐 수 있게 합니다.
        setGovSyncWarning(payload?.message || `자동 수집에 실패했습니다 (응답 코드 ${response.status}). 처리 시간이 길어져 시간 초과됐을 수 있습니다 — 잠시 후 다시 시도해주세요.`);
        return null;
      }
      setGovSyncResult(payload);
      return payload as GovSyncResult;
    } catch (error) {
      setGovSyncWarning(error instanceof Error ? error.message : "네트워크 오류로 자동 수집하지 못했습니다.");
      return null;
    } finally {
      setGovSyncBusy(false);
    }
  }

  async function handleGovAutoSync() {
    const payload = await runGovAutoSync();
    if (payload) loadLeads();
  }

  // "계속 이어서 훑기" — 안전 상한 안에서 미완료 시군구 커서를 이어서 호출합니다. 이미 실행
  // 중이면 다시 누르는 것은 중단 역할을 합니다.
  async function handleGovAutoSyncChain() {
    if (govChainRunning) {
      govChainStopRef.current = true;
      return;
    }
    govChainStopRef.current = false;
    setGovChainRunning(true);
    setGovChainRounds(0);
    setGovChainTotals({ fetched: 0, inserted: 0, updated: 0 });
    let startPage: number | undefined;
    let scannedSoFar = 0;
    let totalPages = 0;
    for (let round = 0; round < 25; round++) {
      if (govChainStopRef.current) break;
      const payload = await runGovAutoSync(startPage);
      if (!payload) break;
      setGovChainRounds(round + 1);
      setGovChainTotals((totals) => ({
        fetched: totals.fetched + payload.fetched,
        inserted: totals.inserted + payload.ingest.inserted,
        updated: totals.updated + payload.ingest.updated
      }));
      if (!payload.nextStartPage || !payload.totalPages) break;
      totalPages = payload.totalPages;
      scannedSoFar += payload.scannedPages || 0;
      if (scannedSoFar >= totalPages) break;
      startPage = payload.nextStartPage;
    }
    setGovChainRunning(false);
    loadLeads();
  }

  // 서울시 공공데이터(서울 열린데이터광장) 자동 수집: SEOUL_OPENDATA_API_KEY 필요.
  // days=14(이 소스의 최대 조회 범위) — 행정안전부 소스와 같은 이유로 구간 회전 방식이라, days를
  // 크게 잡을수록 오늘 훑는 구간 안에서 더 많은 변경분이 걸립니다(2026-08-23 피드백 대응).
  async function runSeoulAutoSync(startPage?: number): Promise<SeoulSyncResult | null> {
    setSeoulSyncBusy(true);
    setSeoulSyncWarning("");
    try {
      const response = await fetchWithTimeout(
        withPermitLeadCompanyQuery("/api/leads/permits/seoul-sync"),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(startPage ? { days: 14, startPage } : { days: 14 })
        },
        // 55초로 늘린 이유는 runGovAutoSync 쪽 주석과 동일합니다(같은 20초 스캔 예산 구조).
        55000
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setSeoulSyncWarning(payload?.message || `자동 수집에 실패했습니다 (응답 코드 ${response.status}). 처리 시간이 길어져 시간 초과됐을 수 있습니다 — 잠시 후 다시 시도해주세요.`);
        return null;
      }
      setSeoulSyncResult(payload);
      return payload as SeoulSyncResult;
    } catch (error) {
      setSeoulSyncWarning(error instanceof Error ? error.message : "네트워크 오류로 자동 수집하지 못했습니다.");
      return null;
    } finally {
      setSeoulSyncBusy(false);
    }
  }

  async function handleSeoulAutoSync() {
    const payload = await runSeoulAutoSync();
    if (payload) loadLeads();
  }

  // "계속 이어서 훑기" — handleGovAutoSyncChain과 동일한 방식(서울은 데이터가 훨씬 적어 보통 몇
  // 라운드 안에 전체를 다 훑습니다).
  async function handleSeoulAutoSyncChain() {
    if (seoulChainRunning) {
      seoulChainStopRef.current = true;
      return;
    }
    seoulChainStopRef.current = false;
    setSeoulChainRunning(true);
    setSeoulChainRounds(0);
    setSeoulChainTotals({ fetched: 0, inserted: 0, updated: 0 });
    let startPage: number | undefined;
    let scannedSoFar = 0;
    let totalPages = 0;
    for (let round = 0; round < 25; round++) {
      if (seoulChainStopRef.current) break;
      const payload = await runSeoulAutoSync(startPage);
      if (!payload) break;
      setSeoulChainRounds(round + 1);
      setSeoulChainTotals((totals) => ({
        fetched: totals.fetched + payload.fetched,
        inserted: totals.inserted + payload.ingest.inserted,
        updated: totals.updated + payload.ingest.updated
      }));
      if (!payload.nextStartPage || !payload.totalPages) break;
      totalPages = payload.totalPages;
      scannedSoFar += payload.scannedPages || 0;
      if (scannedSoFar >= totalPages) break;
      startPage = payload.nextStartPage;
    }
    setSeoulChainRunning(false);
    loadLeads();
  }

  // 두 데이터 소스 모두 매일 새벽 cron으로 이미 자동 수집됩니다(설정된 소스만). 이 버튼은 지금 바로 최신
  // 데이터를 당겨오고 싶을 때 쓰는 수동 새로고침이라, 소스별로 따로 누르지 않도록 한 번에 묶어서 호출합니다.
  async function handleAllSourcesSync() {
    await Promise.all([handleGovAutoSync(), handleSeoulAutoSync()]);
  }

  // "계속 이어서 훑기"의 두 소스 동시 실행 버전 — 시간이 오래 걸려도 되니 전국을 최대한 넓게
  // 훑고 싶을 때 한 번에 누르는 버튼입니다.
  // 2026-09-07 라이브 검증 중 실제로 재현된 버그: 두 소스 체인이 독립적으로 도는데(예: 전국
  // 쪽이 네트워크 타임아웃으로 먼저 끝나고 서울 쪽은 계속 도는 중), 그 상태에서 이 버튼을 다시
  // 누르면 "이미 끝난 전국 체인"은 govChainRunning이 false라서 handleGovAutoSyncChain이 중단이
  // 아니라 새로 시작해버렸습니다(서울 체인만 중단됨). 버튼을 다시 눌렀을 때는 "둘 중 하나라도
  // 돌고 있으면 전부 중단"만 하고, 완전히 둘 다 멈춰 있을 때만 새로 시작하도록 바꿉니다.
  async function handleAllSourcesSyncChain() {
    if (govChainRunning || seoulChainRunning) {
      govChainStopRef.current = true;
      seoulChainStopRef.current = true;
      return;
    }
    await Promise.all([handleGovAutoSyncChain(), handleSeoulAutoSyncChain()]);
  }

  // "기거래처 주변 리드 + 업종 유사도" 추천 점수 갱신(2026-08-24 피드백: "거래 성사 확률이 높은 곳을
  // 추천해야 한다"). 기존 리드 탐색(전체 거래처 반경) 지오코딩을 재사용해 route_fit_score/
  // industry_fit_score를 다시 계산하므로, 버튼을 눌러야만 실행됩니다(Tmap 호출량 때문에 자동 실행 안 함).
  async function handleRecommendationRefresh() {
    setRecommendBusy(true);
    setRecommendMessage("");
    try {
      const response = await fetchWithTimeout(
        withPermitLeadCompanyQuery("/api/leads/permits/recommend-refresh"),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ radiusKm: 30 })
        },
        25000
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        setRecommendMessage(payload?.message || "추천 점수 갱신에 실패했습니다.");
        return;
      }
      const industryLabel = payload.topIndustries?.length ? payload.topIndustries.join("·") : "확인 필요";
      setRecommendMessage(`${payload.updated.toLocaleString()}곳 갱신 완료 · 주력 업종: ${industryLabel}`);
      setRecommendTopIndustries(Array.isArray(payload.topIndustries) ? payload.topIndustries : []);
      loadLeads();
    } catch {
      setRecommendMessage("추천 점수 갱신 중 오류가 발생했습니다.");
    } finally {
      setRecommendBusy(false);
    }
  }

  async function runLeadAction(lead: PermitLeadItem, actionType: PermitLeadActionKind, result?: string, memo?: string, followUpAt?: string): Promise<PermitLeadActionResult> {
    setActionMessage("");
    const outcome = await requestPermitLeadAction(lead, actionType, result, memo, followUpAt);
    if (!outcome.ok) {
      setActionMessage(outcome.message || "처리에 실패했습니다.");
      return outcome;
    }
    setActionMessage(`${lead.businessName} · "${outcome.status}"로 갱신했습니다.`);
    if (actionType === "exclude") {
      setSelectedLead(null);
      setSelectedLeadIntent("");
    } else {
      setSelectedLead((current) => (current?.id === lead.id ? { ...current, status: outcome.status || current.status } : current));
      setLeads((current) => current.map((item) => (item.id === lead.id ? { ...item, status: outcome.status || item.status } : item)));
    }
    void loadLeads();
    return outcome;
  }

  async function convertToCustomer(lead: PermitLeadItem): Promise<PermitLeadConvertResult> {
    setActionMessage("");
    const outcome = await requestPermitLeadConversion(lead, confirm);
    if (outcome.message) setActionMessage(outcome.message);
    if (outcome.ok) void loadLeads();
    return outcome;
  }

  async function runNearbySearch() {
    setNearbyError("");
    if (anchorMode === "customer" && !anchorCustomerId) {
      setNearbyError("기준 거래처를 선택하세요.");
      return;
    }
    const anchorStore = geocodableStores.find((store) => store.id === anchorCustomerId);
    if (anchorMode === "customer" && !anchorStore) {
      setNearbyError("선택한 거래처에 주소 정보가 없습니다.");
      return;
    }

    setNearbySearching(true);
    setNearbyResult(null);
    try {
      const response = await fetchWithTimeout(
        withPermitLeadCompanyQuery("/api/leads/permits/nearby"),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            anchorMode,
            anchorCustomer: anchorStore ? { id: anchorStore.id, name: anchorStore.name, address: anchorStore.address } : undefined,
            radiusKm
          })
        },
        25000
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setNearbyError(payload?.message || "리드 탐색에 실패했습니다.");
        return;
      }
      setNearbyResult(payload);
      setShowNearbyOnly(true);
    } catch {
      setNearbyError("네트워크 오류로 리드 탐색을 완료하지 못했습니다.");
    } finally {
      setNearbySearching(false);
    }
  }

  async function downloadPermitLeadsExcel() {
    setActionMessage("");
    try {
      const writeXlsxFileModule = await import("write-excel-file/browser");
      const headerRow = [
        "상호명",
        "사업자번호",
        "대표자",
        "업종",
        "인허가/개시일",
        "영업상태",
        "주소",
        "전화",
        "관할기관",
        "추천등급",
        "다음 액션",
        "상태",
        ...(showNearbyOnly && nearbyResult ? ["거리(km)"] : [])
      ].map((value) => ({ fontWeight: "bold" as const, value }));
      const dataRows = filteredLeads.map((lead) => [
        { value: lead.businessName },
        { value: lead.businessNumber || "" },
        { value: lead.representativeName || "" },
        { value: lead.industryPrimary },
        { value: getPermitLeadOpenDate(lead) || "" },
        { value: lead.permitStatus || "" },
        { value: lead.address || "" },
        { value: lead.phone || "" },
        { value: lead.jurisdiction || "" },
        { value: lead.grade || "" },
        { value: lead.nextAction || "" },
        { value: lead.status },
        ...(showNearbyOnly && nearbyResult ? [{ value: nearbyDistanceById.get(lead.id) ?? "" }] : [])
      ]);
      await writeXlsxFileModule.default([headerRow, ...dataRows], { sheet: "신규 리드" }).toFile("신규_리드.xlsx");
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : "엑셀 다운로드에 실패했습니다.");
    }
  }

  const mapLeadMarkers: KakaoMapMarker[] = useMemo(() => {
    if (viewMode !== "map") return [];
    return filteredLeads
      .filter((lead) => !isHiddenLeadStatus(lead.status) && lead.address)
      .map((lead) => ({
        id: lead.id,
        name: lead.businessName,
        address: lead.address!,
        label: `${favorites.favoriteIds.has(lead.id) ? "★ " : ""}${lead.leadPeriod === "today" ? "오늘" : lead.grade || "신규"}`,
        leadType: "new" as const,
        markerColor: favorites.favoriteIds.has(lead.id) ? LEAD_FAVORITE_MARKER_COLOR : undefined,
        tone: "lead" as const,
        grade: (lead.grade || undefined) as "A" | "B" | "C" | undefined,
        // 2026-09-07 피드백("신규 리드가 의정부쪽으로 모여져있어서 확인이 필요해") 대응: 서울/카카오
        // 리드 소스는 이미 정확한 위경도를 갖고 있는데도 여기서 버리고 매번 주소 텍스트로 재지오코딩
        // 했습니다. 지오코딩은 부정확한 매칭이 나와도 성공(OK)으로 처리되어 서로 다른 주소가 같은
        // 좌표로 뭉치는 원인이 됩니다. 저장된 좌표가 있으면 그대로 넘겨서(KakaoAddressMap이 lat/lng가
        // 있으면 지오코딩을 건너뜁니다) 실제 위치에 정확히 찍히게 합니다.
        lat: Number.isFinite(lead.latitude) ? lead.latitude : undefined,
        lng: Number.isFinite(lead.longitude) ? lead.longitude : undefined,
        x: 0,
        y: 0
      }));
  }, [favorites.favoriteIds, filteredLeads, viewMode]);

  const summary = queues?.summary;
  const govRestaurantConfigured = Boolean(sourceStatus?.sources?.govRestaurant);
  const govSyncStaleWarning = sourceStatus?.syncStatus?.gov.status === "error"
    ? sourceStatus.syncStatus.gov.message || "전국 공공데이터 수집 상태를 확인해 주세요."
    : "";
  const seoulRestaurantConfigured = Boolean(sourceStatus?.sources?.seoulRestaurant);
  const kakaoKeywordSearchConfigured = Boolean(sourceStatus?.sources?.kakaoKeywordSearch);
  const keywordVolumeSourceConfigured = Boolean(sourceStatus?.enrichment?.keywordVolume);
  const googleReviewsSourceConfigured = Boolean(sourceStatus?.enrichment?.googleReviews);
  const leadSourceCards = [
    {
      description: uploadResult ? `신규 ${uploadResult.inserted.toLocaleString()} · 갱신 ${uploadResult.updated.toLocaleString()}` : "ERP/공공데이터 파일 직접 반영",
      status: uploadBusy ? "처리 중" : uploadResult ? "최근 업로드 완료" : "필요 시 사용",
      tone: uploadWarning ? "warning" : uploadResult ? "ready" : "idle",
      title: "수동 업로드"
    },
    {
      description: govSyncResult
        ? `수집 ${govSyncResult.fetched.toLocaleString()} · 신규 ${govSyncResult.ingest.inserted.toLocaleString()}`
        : govSyncWarning || govSyncStaleWarning || "전국 음식점 인허가",
      status: govSyncBusy ? "수집 중" : govSyncWarning || govSyncStaleWarning ? "확인 필요" : govSyncResult || govRestaurantConfigured ? "연결됨" : "설정 필요",
      tone: govSyncWarning || govSyncStaleWarning || (!govRestaurantConfigured && sourceStatus) ? "warning" : govSyncResult || govRestaurantConfigured ? "ready" : "idle",
      title: "전국 공공데이터"
    },
    {
      description: seoulSyncResult
        ? `수집 ${seoulSyncResult.fetched.toLocaleString()} · 신규 ${seoulSyncResult.ingest.inserted.toLocaleString()}`
        : seoulSyncWarning || "서울 음식점 좌표 포함",
      status: seoulSyncBusy ? "수집 중" : seoulSyncResult || seoulRestaurantConfigured ? "연결됨" : seoulSyncWarning ? "확인 필요" : "설정 필요",
      tone: seoulSyncWarning || (!seoulRestaurantConfigured && sourceStatus) ? "warning" : seoulSyncResult || seoulRestaurantConfigured ? "ready" : "idle",
      title: "서울시 공공데이터"
    },
    {
      description: keywordSweepResult
        ? `기준점 ${keywordSweepResult.anchorsUsed.toLocaleString()} · 신규 ${keywordSweepResult.ingest.inserted.toLocaleString()}`
        : keywordSweepWarning || "운영중 매장(개업일 무관)",
      status: keywordSweepBusy ? "탐색 중" : keywordSweepResult || kakaoKeywordSearchConfigured ? "연결됨" : keywordSweepWarning ? "확인 필요" : "설정 필요",
      tone: keywordSweepWarning || (!kakaoKeywordSearchConfigured && sourceStatus) ? "warning" : keywordSweepResult || kakaoKeywordSearchConfigured ? "ready" : "idle",
      title: "영업리드 탐색"
    }
  ];
  const externalSourceSummary = [
    keywordVolumeSourceConfigured ? "검색량 연결" : "검색량 설정 필요",
    googleReviewsSourceConfigured ? "리뷰 연결" : "리뷰 설정 필요"
  ].join(" · ");
  const isSalesLeadPage = leadQualityMode === "keyword";
  const activeFilterCount = [
    periodFilter !== "all",
    openDateFilterMode !== "all",
    industryFilter.length > 0,
    Boolean(actionFilter),
    Boolean(statusFilter),
    Boolean(gradeFilter),
    hasPhoneOnly,
    hasInstagramOnly,
    hasTalktalkOnly,
    hasEmailOnly,
    hasFaxOnly,
    uncontactedOnly,
    Boolean(kakaoMatchFilter),
    !excludeExcluded,
    showNearbyOnly,
    Boolean(tableSearch),
    Boolean(regionFilter),
    hasStoreAreaFilter(areaFilter),
    reminderOnly,
    Boolean(businessHoursFilter),
    showOutsideSalesArea,
    showClosedOrNonTarget
  ].filter(Boolean).length;
  const leadPageCopy = isSalesLeadPage
    ? {
        eyebrow: "SALES PIPELINE",
        title: "영업 리드",
        description: "선별된 영업 후보의 접촉·견적·후속 일정을 한곳에서 실행합니다.",
        resultLabel: LEAD_WORKFLOW_TABS.find((item) => item.id === workflowTab)?.label || "영업 후보",
        searchPlaceholder: "상호명·지역·전화·인스타 ID로 영업 후보 검색",
        role: "배정 후 실행 · 접촉 · 견적"
      }
    : {
        eyebrow: "NEW OPENING SIGNALS",
        title: "신규 리드",
        description: "인허가·개업 신호를 수집하고 검증해 영업할 후보를 선별합니다.",
        resultLabel: "새 매장",
        searchPlaceholder: "상호명·주소·전화로 신규 개업 후보 검색",
        role: "탐색 · 수집 · 후보 발굴"
      };

  function LeadSortableHeader({
    className = "",
    label,
    sortKeyValue,
    helpText
  }: {
    className?: string;
    label: string;
    sortKeyValue: LeadTableSortKey;
    helpText?: string;
  }) {
    const isActive = tableSortKey === sortKeyValue;
    return (
      <th className={`border-r border-slate-200 px-3 py-2 ${className}`}>
        <span className="inline-flex items-center gap-1">
          <button className={`inline-flex items-center gap-1 hover:text-slate-900 ${isActive ? "text-slate-900" : ""}`} onClick={() => toggleTableSort(sortKeyValue)} type="button">
            {label}
            {isActive ? tableSortDirection === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" /> : <ArrowUpDown className="h-3 w-3 text-slate-300" />}
          </button>
          {helpText ? (
            <details className="group relative" onClick={(event) => event.stopPropagation()}>
              <summary aria-label={`${label} 설명`} className="grid h-5 w-5 cursor-pointer list-none place-items-center rounded-full text-xs font-black text-slate-400 hover:bg-slate-200 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500">ⓘ</summary>
              <span className="absolute left-0 top-6 z-30 block w-64 rounded-lg border border-slate-200 bg-white p-3 text-left text-xs font-semibold leading-5 text-slate-600 shadow-xl">{helpText}</span>
            </details>
          ) : null}
        </span>
      </th>
    );
  }

  return (
    <section className={`${isSalesLeadPage ? "lead-theme-sales" : "lead-theme-new"} flex min-h-[480px] min-w-0 w-full max-w-full flex-1 flex-col gap-2 overflow-x-clip rounded-b-lg bg-[#f6f8fb] p-2 pb-6 sm:p-3 sm:pb-6 ${selectedLead && detailMode === "drawer" ? "lg:pr-[calc(min(46vw,720px)+0.75rem)]" : ""}`}>
      {confirmDialog}
      {/* 11/4: 신규/영업 리드는 왼쪽 메뉴 하나(리드)로 합치고, 화면 왼쪽 위 스위치로 전환합니다. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {distributorSales ? <nav aria-label="영업 대상" className={`inline-flex ${tabSegmentGroupClass}`}>
          {([["restaurant", "매장"], ["distributor", "유통사"]] as const).map(([id, label]) => <TabButton role="button" selected={targetType === id} variant="segment" key={id} onClick={() => setTargetType(id)} type="button">{label}</TabButton>)}
        </nav> : null}
        {distributorSales && targetType === "distributor" ? <button className="min-h-[44px] rounded-lg border border-teal-700 bg-white px-3 text-sm font-bold text-teal-800" onClick={() => setKakaoDrawer(true)} type="button">+ 카카오에서 찾기</button> : null}
        {kakaoDrawer ? <DistributorKakaoDrawer buildUrl={withPermitLeadCompanyQuery} onAdded={() => loadLeads()} onClose={() => setKakaoDrawer(false)} /> : null}
        <nav aria-label="리드 탭" className="flex max-w-full overflow-x-auto rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
          {LEAD_WORKFLOW_TABS.map((item) => {
            const current = item.id === workflowTab;
            const count = workflowTabCounts[item.id];
            return (
              <button
                aria-current={current ? "page" : undefined}
                className={`flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-black transition lg:min-h-0 ${current ? (leadWorkflowPageMode(item.id) === "keyword" ? "bg-emerald-700 text-white" : "lead-theme-new bg-[var(--lead-700)] text-white") : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"}`}
                key={item.id}
                onClick={() => { if (!current) window.location.assign(withPermitLeadCompanyQuery(`/leads?type=${leadWorkflowPageMode(item.id)}&tab=${item.id}`)); }}
                type="button"
              >
                {item.label}
                {typeof count === "number" ? <span className={`text-xs font-bold ${current ? "text-white/80" : "text-slate-400"}`}>{count.toLocaleString()}</span> : null}
              </button>
            );
          })}
        </nav>
        <p className="text-xs font-semibold text-slate-500">{LEAD_WORKFLOW_TABS.find((item) => item.id === workflowTab)?.description}</p>
      </div>

      {leadQualityMode === "keyword" ? <details className="maju-section-card group" open>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-slate-950">오늘 할 일</p>
            <p className="mt-0.5 text-xs text-slate-500">전화·DM·정보 보강·방문·견적 후속 대상을 우선순위별로 확인합니다.</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-700">
              {((queues?.smsToday.length || 0) + (queues?.dmCandidates.length || 0) + (queues?.quoteFollowUps.length || 0)).toLocaleString()}건 우선
            </span>
            <ChevronDown className="h-4 w-4 text-slate-400 transition group-open:rotate-180" />
          </div>
        </summary>
        <div className="grid gap-2 border-t border-slate-100 p-3 md:grid-cols-2 xl:grid-cols-3">
        <PermitLeadQueueCard
          description="010 휴대폰 번호가 확인된 미연락 매장"
          icon={Phone}
          leads={queues?.smsToday || []}
          onFocus={() => focusLeadQueue("오늘 문자", queues?.smsToday || [])}
          tone="teal"
          title="오늘 문자"
        />
        <PermitLeadQueueCard
          description="인스타·플레이스 확인 후 DM 문안 복사"
          icon={Instagram}
          leads={queues?.dmCandidates || []}
          onFocus={() => focusLeadQueue("오늘 DM", queues?.dmCandidates || [])}
          tone="pink"
          title="DM 후보"
        />
        <PermitLeadQueueCard
          description="주소·전화·업종을 보강하면 영업 가능"
          icon={ListFilter}
          leads={queues?.needsEnrichment || []}
          onFocus={() => focusLeadQueue("정보 보강", queues?.needsEnrichment || [])}
          tone="amber"
          title="정보 보강"
        />
        <PermitLeadQueueCard
          description="기존 거래처 권역과 겹치는 방문 후보"
          icon={MapPin}
          leads={queues?.visitThisWeek || []}
          onFocus={() => {
            setShowNearbyOnly(false);
            setTableSearch("");
            if (queues?.visitThisWeek?.[0]) setSelectedLead(queues.visitThisWeek[0]);
          }}
          tone="blue"
          title="방문 후보"
        />
        <PermitLeadQueueCard
          description="관심 확인 후 견적서 작성이 필요한 리드"
          icon={FileImage}
          leads={queues?.quoteRequests || []}
          onFocus={() => focusLeadStatus("견적 요청", queues?.quoteRequests || [])}
          tone="teal"
          title="견적 요청"
        />
        <PermitLeadQueueCard
          description="견적 발송 후 재연락이 필요한 리드"
          icon={MessageCircle}
          leads={queues?.quoteFollowUps || []}
          onFocus={() => focusQuoteFollowUps(queues?.quoteFollowUps || [])}
          tone="pink"
          title="견적 후속"
        />
        </div>
      </details> : null}

      {leadQualityMode === "keyword" ? <details className="maju-section-card group">
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div>
            <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-950">
              <MapPinPlus className="h-4 w-4 text-primary" />
              영업리드 확장 탐색 · 수집 도구
            </p>
            <p className="mt-0.5 text-xs font-semibold text-slate-500">
              {keywordSearchRegions.length.toLocaleString()}개 추가 지역 · {kakaoKeywordSearchConfigured ? "카카오 탐색 연결됨" : "카카오 키 설정 필요"}
            </p>
          </div>
          <span className="flex items-center gap-2 text-xs font-black text-slate-500">
            {keywordSweepBusy ? "탐색 중" : "필요할 때 펼치기"}
            <ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
          </span>
        </summary>
        <div className="border-t border-slate-100 p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="max-w-3xl text-xs font-semibold leading-5 text-slate-500">
            개업일자와 무관한 운영 매장을 등록 거래처 반경과 추가 지역에서 탐색합니다. 야간에는 기준점 일부를 자동 순환합니다.
          </p>
          <button className="maju-button-secondary h-8 w-full shrink-0 justify-center text-xs sm:w-auto" disabled={keywordSweepBusy || !kakaoKeywordSearchConfigured} onClick={() => void handleKeywordLeadSweep()} type="button">
            {keywordSweepBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Radar className="h-3.5 w-3.5" />}
            {keywordSweepBusy ? "탐색 중" : "영업리드 추가 탐색"}
          </button>
        </div>
        {keywordSweepBusy ? <LoadingState className="mt-2 !justify-start !border-0 !bg-teal-50 !px-3 !py-2 !text-teal-700" label="기준점별 매장을 검색하고 중복 거래처를 제외하는 중입니다..." /> : null}
        {!kakaoKeywordSearchConfigured && sourceStatus ? (
          <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">KAKAO_REST_KEY가 설정되지 않아 영업리드 확장 탐색을 쓸 수 없습니다.</p>
        ) : null}
        {keywordSweepWarning ? <p className="mt-2 rounded-md bg-destructive/10 px-3 py-2 text-xs font-bold text-destructive">{keywordSweepWarning}</p> : null}
        {keywordSweepResult ? (
          <div className="mt-2 flex flex-wrap gap-2 rounded-md bg-slate-50 p-3 text-xs font-bold text-slate-600">
            <span>기준점 {keywordSweepResult.anchorsUsed.toLocaleString()}곳</span>
            <span>검색 {keywordSweepResult.callsMade.toLocaleString()}회</span>
            <span className="text-slate-700">후보 {keywordSweepResult.candidatesFound.toLocaleString()}곳</span>
            <span className="text-emerald-700">신규 {keywordSweepResult.ingest.inserted.toLocaleString()}</span>
          </div>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            className="h-9 min-w-0 flex-1 rounded-md border border-input bg-white px-3 text-xs font-bold outline-none focus:ring-2 focus:ring-ring"
            onChange={(event) => setNewRegionLabel(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void handleAddKeywordSearchRegion();
            }}
            placeholder="탐색 지역 추가 (예: 서울 마포구 합정동)"
            value={newRegionLabel}
          />
          <button className="maju-button-secondary h-9 text-xs" disabled={regionBusy || !newRegionLabel.trim()} onClick={() => void handleAddKeywordSearchRegion()} type="button">
            추가
          </button>
        </div>
        {regionMessage ? <p className="mt-1.5 text-xs font-bold text-destructive">{regionMessage}</p> : null}
        {keywordSearchRegions.length ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {keywordSearchRegions.map((region) => (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 py-1 pl-3 pr-1.5 text-xs font-bold text-slate-700" key={region.id}>
                {region.label}
                {typeof region.latitude !== "number" ? <span className="text-amber-600">(좌표 확인 필요)</span> : null}
                <button
                  aria-label={`${region.label} 삭제`}
                  className="rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                  disabled={regionBusy}
                  onClick={() => void handleRemoveKeywordSearchRegion(region.id)}
                  type="button"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        ) : null}
        </div>
      </details> : null}

      {/* 2026-12-14: 영업 동선 만들기는 신규·영업 리드 어느 쪽에서든 바로 보이게(접힌 공급원 상세 안에 두지 않음). */}
      <SalesRoutePlanner />

      {leadQualityMode === "permit" ? <div className="maju-section-card">
        {/* 2026-09-01 피드백: "리드 공급원은 굳이 안보여줘도돼" — 항상 보이던 리드 공급원 카드를
            이 접힌 상세 섹션 안으로 옮겨, 기본 화면에서는 숨기고 필요할 때만 펼쳐 보게 합니다. */}
        <ListRowButton className="justify-between rounded-none border-b border-slate-200 px-4 py-3" onClick={() => setUploadOpen((value) => !value)} type="button">
          <span className="flex items-center gap-2">
            <Upload className="h-4 w-4 text-slate-400" />
            <span className="text-sm font-black text-slate-950">리드 공급원·파일 업로드 상세</span>
          </span>
          <ChevronDown className={`h-4 w-4 text-slate-400 transition ${uploadOpen ? "rotate-180" : ""}`} />
        </ListRowButton>
        {uploadOpen ? (
          <div className="space-y-3 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-500">신규리드는 공공 인허가와 업로드 파일에서 들어오고, 영업리드는 외부 정보 보강 후 우선순위를 정합니다.</p>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2.5 py-1 text-xs font-black ring-1 ring-inset ${
                  keywordVolumeSourceConfigured && googleReviewsSourceConfigured
                    ? "bg-teal-50 text-teal-700 ring-teal-100"
                    : "bg-amber-50 text-amber-800 ring-amber-100"
                }`}>
                  {externalSourceSummary}
                </span>
                <button className="maju-button-secondary h-8 text-xs" disabled={anySyncBusy} onClick={() => void handleAllSourcesSync()} type="button">
                  <Radar className="h-3.5 w-3.5" />
                  {anySyncBusy ? "수집 중" : "전체 소스 갱신"}
                </button>
                <button
                  className="maju-button-secondary h-8 text-xs"
                  disabled={recommendBusy}
                  onClick={() => void handleRecommendationRefresh()}
                  title="기거래처 반경 안 리드에 근접도 점수를, 주력 업종과 같은 리드에 업종 가산점을 매깁니다."
                  type="button"
                >
                  {recommendBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Radar className="h-3.5 w-3.5" />}
                  {recommendBusy ? "계산 중" : "추천 점수 갱신"}
                </button>
              </div>
            </div>
            {recommendBusy ? <LoadingState className="!justify-start !border-0 !bg-teal-50 !px-3 !py-2 !text-teal-700" label="거래처 거리와 업종 적합도를 계산해 추천 순위를 갱신하는 중입니다..." /> : null}
            {recommendMessage ? <p className="text-xs font-bold text-teal-700">{recommendMessage}</p> : null}
            <LeadIndustryKakaoPanel onDone={() => void loadLeads()} />
            {govSyncStaleWarning ? <p className="rounded-md bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700">{govSyncStaleWarning}</p> : null}
            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
              {leadSourceCards.map((source) => (
                <LeadSourceStatusCard
                  description={source.description}
                  key={source.title}
                  status={source.status}
                  title={source.title}
                  tone={source.tone as "idle" | "ready" | "warning"}
                />
              ))}
            </div>
            <p className="text-xs font-semibold leading-5 text-slate-500">
              연결된 데이터 소스(지방행정 인허가·전국/서울시 공공데이터)는 <span className="text-slate-700">매일 새벽 자동으로 수집</span>됩니다. 직접
              모은 엑셀/CSV 파일을 올리거나, 지금 바로 최신 데이터를 확인하고 싶을 때만 아래 버튼을 누르면 됩니다. 같은 사업자번호는 최신 인허가
              상태로 갱신되고, 이미 거래처로 등록된 사업자번호는 자동으로 제외 처리됩니다.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <label className="maju-button-primary inline-flex w-fit cursor-pointer">
                <Upload className="h-4 w-4" />
                {uploadBusy ? "업로드 중..." : "파일 선택"}
                <input
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  disabled={uploadBusy}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void handleFileUpload(file);
                    event.target.value = "";
                  }}
                  type="file"
                />
              </label>
              <button className="maju-button-secondary inline-flex w-fit items-center gap-2" disabled={anySyncBusy} onClick={() => void handleAllSourcesSync()} type="button">
                <Radar className="h-4 w-4" />
                {anySyncBusy ? "수집 중..." : "신규 리드 지금 수집"}
              </button>
              <button
                className={`inline-flex w-fit items-center gap-2 rounded-md px-3 py-1.5 text-xs font-black ring-1 ring-inset ${
                  govChainRunning || seoulChainRunning
                    ? "bg-rose-50 text-rose-700 ring-rose-200"
                    : "bg-teal-50 text-teal-700 ring-teal-200"
                }`}
                disabled={(govSyncBusy || seoulSyncBusy) && !govChainRunning && !seoulChainRunning}
                onClick={() => void handleAllSourcesSyncChain()}
                title="회사 영업 지역의 시군구별 최신 데이터를 먼저 확인하고, 미완료 지역은 저장된 커서부터 이어서 수집합니다."
                type="button"
              >
                <Radar className="h-3.5 w-3.5" />
                {govChainRunning || seoulChainRunning ? "이어서 훑는 중 (누르면 중단)" : "끊어서 이어서 계속 수집"}
              </button>
              <button
                className="text-xs font-bold text-slate-400 underline decoration-dotted underline-offset-2 hover:text-slate-600"
                onClick={() => setShowSourceDetails((value) => !value)}
                type="button"
              >
                {showSourceDetails ? "소스 정보 접기" : "어떤 소스에서 가져오나요?"}
              </button>
            </div>
            {govChainRunning || seoulChainRunning || govChainRounds > 0 || seoulChainRounds > 0 ? (
              <p className="text-xs font-bold text-teal-700">
                영업 지역 공공데이터 {govChainRounds}회 커서 진행(수집 {govChainTotals.fetched.toLocaleString()}·신규 {govChainTotals.inserted.toLocaleString()})
                {" · "}
                서울시 공공데이터 {seoulChainRounds}회 구간 진행(수집 {seoulChainTotals.fetched.toLocaleString()}·신규 {seoulChainTotals.inserted.toLocaleString()})
                {govChainRunning || seoulChainRunning ? " — 계속 진행 중입니다, 창을 닫지 말고 기다려주세요." : " — 완료"}
              </p>
            ) : null}
            {showSourceDetails ? (
              <p className="text-xs font-semibold leading-4 text-slate-400">
                &quot;영업 지역 공공데이터&quot;는 행정안전부 음식점 조회서비스에서 회사 영업 지역에 해당하는 시군구의 최신 100행을 먼저 확인하고,
                미완료 지역은 저장된 커서부터 다음 실행에 이어갑니다(GOV_RESTAURANT_API_KEY 필요). &quot;서울시 공공데이터&quot;는 서울 열린데이터광장에서
                가져오며 좌표를 직접 변환합니다(SEOUL_OPENDATA_API_KEY 필요). 미설정된 소스는 건너뜁니다.
              </p>
            ) : null}
            {uploadWarning ? <p className="rounded-md bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">{uploadWarning}</p> : null}
            {uploadResult ? (
              <div className="flex flex-wrap gap-2 rounded-md bg-slate-50 p-3 text-xs font-bold text-slate-600">
                <span>총 {uploadResult.total.toLocaleString()}행</span>
                <span className="text-emerald-700">신규 {uploadResult.inserted.toLocaleString()}</span>
                <span className="text-teal-700">갱신 {uploadResult.updated.toLocaleString()}</span>
                <span className="text-slate-500">기존 거래처 중복 {uploadResult.duplicates.toLocaleString()}</span>
                <span className="text-slate-500">비활성 제외 {uploadResult.excludedInactive.toLocaleString()}</span>
                <span className="text-slate-500">비대상 업종 제외 {uploadResult.excludedNonTarget.toLocaleString()}</span>
                {uploadResult.skippedNoName ? <span className="text-rose-600">상호명 없음 건너뜀 {uploadResult.skippedNoName.toLocaleString()}</span> : null}
              </div>
            ) : null}
            <div className="rounded-md border border-slate-200 bg-white p-3 text-xs font-bold leading-5"><GovSyncOverview /></div>
            {sourceStatus?.syncStatus ? (
              <div className="space-y-1 rounded-md border border-slate-200 bg-white p-3 text-xs font-bold leading-5">
                <p className="text-slate-500">야간 자동 동기화 상태 (새로고침해도 유지됨)</p>
                {(
                  [
                    { key: "gov", label: "전국 공공데이터", entry: sourceStatus.syncStatus.gov },
                    { key: "seoul", label: "서울시 공공데이터", entry: sourceStatus.syncStatus.seoul },
                    { key: "kakaoKeyword", label: "영업리드 탐색", entry: sourceStatus.syncStatus.kakaoKeyword }
                  ] as const
                ).map(({ key, label, entry }) => (
                  <p key={key} className={entry.status === "error" ? "text-rose-600" : entry.lastAt ? "text-slate-700" : "text-slate-400"}>
                    {label} ·{" "}
                    {entry.lastAt
                      ? `${new Date(entry.lastAt).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Seoul" })} ${
                          entry.status === "error" ? "실패" : "성공"
                        }${entry.status === "error" && entry.message ? ` (${entry.message.slice(0, 60)})` : ""}`
                      : "아직 자동 동기화 기록이 없습니다."}
                  </p>
                ))}
              </div>
            ) : null}
            {govSyncResult || seoulSyncResult || govSyncWarning || seoulSyncWarning ? (
              <div className="space-y-1.5 rounded-md bg-slate-50 p-3">
                {govSyncResult ? (
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-teal-800">
                    <span className="text-slate-500">전국 공공데이터 ·</span>
                    <span className="text-emerald-700">신규 {govSyncResult.ingest.inserted.toLocaleString()}</span>
                    <span className="text-teal-700">갱신 {govSyncResult.ingest.updated.toLocaleString()}</span>
                    <span className="text-slate-400">중복 {govSyncResult.ingest.duplicates.toLocaleString()}</span>
                    {govSyncResult.ingest.classifiedAsSalesLead ? (
                      <span className="text-slate-400" title="개업일(인허가일)이 90일보다 오래됐거나 확인되지 않아 신규 리드로는 인정하지 않지만, 리드 자체는 그대로 쌓여 영업리드(검색량·리뷰 기반 타겟팅)로 분류된 건수입니다.">
                        영업리드로 편입(개시일 미확인/오래됨) {govSyncResult.ingest.classifiedAsSalesLead.toLocaleString()}
                      </span>
                    ) : null}
                  </div>
                ) : null}
                {govSyncWarning ? <p className="text-xs font-bold text-amber-800">전국 공공데이터 · {govSyncWarning}</p> : null}
                {seoulSyncResult ? (
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-teal-800">
                    <span className="text-slate-500">서울시 공공데이터 ·</span>
                    <span className="text-emerald-700">신규 {seoulSyncResult.ingest.inserted.toLocaleString()}</span>
                    <span className="text-teal-700">갱신 {seoulSyncResult.ingest.updated.toLocaleString()}</span>
                    <span className="text-slate-400">중복 {seoulSyncResult.ingest.duplicates.toLocaleString()}</span>
                    {seoulSyncResult.ingest.classifiedAsSalesLead ? (
                      <span className="text-slate-400" title="개업일(인허가일)이 90일보다 오래됐거나 확인되지 않아 신규 리드로는 인정하지 않지만, 리드 자체는 그대로 쌓여 영업리드(검색량·리뷰 기반 타겟팅)로 분류된 건수입니다.">
                        영업리드로 편입(개시일 미확인/오래됨) {seoulSyncResult.ingest.classifiedAsSalesLead.toLocaleString()}
                      </span>
                    ) : null}
                  </div>
                ) : null}
                {seoulSyncWarning ? <p className="text-xs font-bold text-amber-800">서울시 공공데이터 · {seoulSyncWarning}</p> : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div> : null}

      <div className="maju-section-card">
        <ListRowButton className="justify-between rounded-none border-b border-slate-200 px-4 py-3" onClick={() => setNearbyOpen((value) => !value)} type="button">
          <span className="flex items-center gap-2">
            <Crosshair className="h-4 w-4 text-teal-600" />
            <span className="text-sm font-black text-slate-950">거래처 권역에서 후보 찾기</span>
            <span className="rounded-full bg-teal-50 px-2 py-0.5 text-xs font-black text-teal-700 ring-1 ring-inset ring-teal-100">
              {isSalesLeadPage ? "방문 동선과 가까운 영업 후보" : "기존 거래처 반경 안 신규 개업"}
            </span>
          </span>
          <ChevronDown className={`h-4 w-4 text-slate-400 transition ${nearbyOpen ? "rotate-180" : ""}`} />
        </ListRowButton>
        {nearbyOpen ? (
          <div className="space-y-3 p-3">
            <p className="text-xs font-semibold leading-5 text-slate-500">
              {isSalesLeadPage
                ? "기존 거래처 1곳 또는 전체 권역을 기준으로 가까운 영업 후보를 찾습니다. 방문 동선에 넣기 좋은 후보를 아래 목록에서 거리순으로 확인할 수 있습니다."
                : "기존 거래처 1곳 또는 전체 권역을 기준으로 반경 안의 신규 개업 후보를 찾습니다. 선점할 매장을 아래 목록에서 거리순으로 확인할 수 있습니다."}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex h-9 items-center rounded-lg border border-slate-200 bg-slate-50 p-1">
                {[
                  { label: "거래처 1곳 기준", value: "customer" as const },
                  { label: "전체 거래처 합집합", value: "all" as const }
                ].map((item) => (
                  <button
                    className={`h-7 rounded-md px-3 text-xs font-black transition ${
                      anchorMode === item.value ? "bg-teal-700 text-white" : "text-slate-500 hover:bg-white hover:text-slate-900"
                    }`}
                    key={item.value}
                    onClick={() => setAnchorMode(item.value)}
                    type="button"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              {anchorMode === "customer" ? (
                <select
                  className="h-9 min-w-[220px] rounded-md border border-slate-200 bg-white px-2 text-xs font-bold text-slate-950 outline-none focus:border-teal-300 focus:ring-2 focus:ring-teal-100"
                  onChange={(event) => setAnchorCustomerId(event.target.value)}
                  value={anchorCustomerId}
                >
                  <option value="">기준 거래처 선택</option>
                  {geocodableStores.map((store) => (
                    <option key={store.id} value={store.id}>
                      {store.name} · {store.address}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="rounded-md bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-500 ring-1 ring-inset ring-slate-200">
                  주소가 확인된 거래처 {geocodableStores.length.toLocaleString()}곳 기준
                </span>
              )}
              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                반경
                <input
                  className="h-9 w-20 rounded-md border border-slate-200 bg-white px-2 text-center text-xs font-bold text-slate-950 outline-none focus:border-teal-300 focus:ring-2 focus:ring-teal-100"
                  min={0.5}
                  max={50}
                  onChange={(event) => setRadiusKm(Number(event.target.value) || 5)}
                  step={0.5}
                  type="number"
                  value={radiusKm}
                />
                km
              </label>
              <button className="maju-button-primary h-9 text-xs" disabled={nearbySearching} onClick={() => void runNearbySearch()} type="button">
                <Crosshair className="h-3.5 w-3.5" />
                {nearbySearching ? "탐색 중..." : "탐색"}
              </button>
              {nearbyResult ? (
                <button
                  className="maju-button-secondary h-9 text-xs"
                  onClick={() => {
                    setNearbyResult(null);
                    setShowNearbyOnly(false);
                  }}
                  type="button"
                >
                  탐색 결과 지우기
                </button>
              ) : null}
            </div>
            {nearbyError ? <p className="rounded-md bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">{nearbyError}</p> : null}
            {nearbyResult ? (
              <div className="flex flex-wrap items-center gap-2 rounded-md bg-teal-50/70 px-3 py-2 text-xs font-bold text-teal-800">
                <span>
                  기준 {nearbyResult.anchorCount.toLocaleString()}곳 · 반경 {nearbyResult.radiusKm}km 안 리드 {nearbyResult.leads.length.toLocaleString()}곳
                </span>
                {nearbyResult.unresolvedAnchorCount ? <span className="text-amber-700">주소 확인 실패 거래처 {nearbyResult.unresolvedAnchorCount}곳</span> : null}
                {nearbyResult.unresolvedLeadCount ? <span className="text-amber-700">주소 확인 실패 리드 {nearbyResult.unresolvedLeadCount}곳</span> : null}
                <label className="ml-auto flex items-center gap-1.5">
                  <input checked={showNearbyOnly} onChange={(event) => setShowNearbyOnly(event.target.checked)} type="checkbox" />
                  표에 탐색 결과만 표시
                </label>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="maju-section-card min-w-0 max-w-full !overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-slate-200 p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-black text-slate-950">{leadPageCopy.resultLabel}</p>
              <span className={`rounded-full px-2 py-0.5 text-xs font-black ${isSalesLeadPage ? "bg-emerald-50 text-emerald-700" : "lead-theme-new bg-[var(--lead-50)] text-[var(--lead-700)]"}`}>
                {filteredLeads.length.toLocaleString()}곳
              </span>
              {activeFilterCount ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-black text-slate-500">필터 {activeFilterCount}개 적용</span> : null}
              {leadServerTotal > leads.length ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-800" title="한 번에 다 받으면 화면이 느려져 점수 높은 순으로 일부만 받았습니다. 지역·업종을 고르면 그 조건 전체를 받아 옵니다.">전체 {leadServerTotal.toLocaleString()}곳 중 점수 상위 {leads.length.toLocaleString()}곳 · 지역·업종으로 좁혀 보세요</span> : null}
            </div>
            <p className="mt-0.5 text-xs font-semibold text-slate-500">
              {isSalesLeadPage ? "우선순위를 검토하고 바로 연락하거나 후속 일정을 관리하세요." : "개업 시점과 업종을 좁혀 먼저 확인할 매장을 선별하세요."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <LeadFavoriteFilter active={favoriteOnly} count={favorites.favoriteIds.size} error={favorites.error} onChange={() => setFavoriteOnly((value) => !value)} onRetry={favorites.retry} status={favorites.status} />
            {(["table", "map"] as const).map((mode) => (
              <Chip
                className="text-xs" selected={viewMode === mode}
                key={mode}
                onClick={() => setViewMode(mode)}
                type="button"
              >
                {mode === "table" ? "표" : "지도"}
              </Chip>
            ))}
          </div>
          <div className="flex w-full items-center gap-1.5 sm:w-auto">
            <button className="maju-button-secondary h-8 text-xs" onClick={() => void downloadPermitLeadsExcel()} type="button">
              <Download className="h-3.5 w-3.5" />
              엑셀 다운로드
            </button>
            <button className="maju-button-secondary h-8 flex-1 justify-center text-xs sm:flex-none" disabled={refreshingLeads} onClick={loadLeads} type="button">
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingLeads ? "animate-spin" : ""}`} />
              {refreshingLeads ? "불러오는 중" : "새로고침"}
            </button>
          </div>
        </div>
        {refreshingLeads && loadState === "ready" ? <LoadingState className="mx-3 mt-2 !justify-start !border-0 !bg-slate-50 !px-3 !py-2" label="최신 리드와 영업 상태를 불러오는 중입니다..." /> : null}
        {leadQualityMode === "keyword" && !keywordVolumeConfigured ? (
          <p className="mx-3 mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">
            네이버 검색량 API가 아직 연결되지 않아 검색량순 정렬을 쓸 수 없습니다. 관리자에게 문의하세요.
          </p>
        ) : null}
        {leadQualityMode === "keyword" && keywordVolumeLoading ? <LoadingState className="mx-3 mt-2 !justify-start !border-0 !bg-emerald-50 !px-3 !py-2 !text-emerald-700" label="검색량과 리뷰 신호를 확인해 영업리드 추천 순서를 계산하는 중입니다..." /> : null}
        {!salesRegionsConfigured ? (
          <div className="mx-3 mt-2 space-y-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
            <div>
              <p className="text-sm font-black text-amber-950">영업할 지역을 골라 주세요</p>
              <p className="mt-1 text-xs font-semibold text-amber-800">현재는 기존 리드를 전체 표시합니다. 지역을 고르면 해당 지역 리드만 보이고 매일 새 리드가 들어옵니다.</p>
            </div>
            <SalesAreaSelector compact onChanged={loadLeads} />
          </div>
        ) : null}

        {/* 11/4: 필터 재정비 — ① 검색 + 핵심 5개(지역·업종·인허가일·단계·규모) ② 빠른 보기 칩 ③ 나머지는 '필터 더보기'.
            업종 칩·인허가월 칩·현재 결과 줄·상단 숫자 카드는 같은 필터의 중복이라 이 두 줄로 합쳤습니다. */}
        <div className="flex min-w-0 flex-col gap-2 border-b border-slate-200 bg-slate-50/60 p-3">
          <div className="grid min-w-0 grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <label className="maju-search-field relative col-span-2 h-9 min-w-0 sm:min-w-[220px] sm:flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                className="h-full w-full border-0 bg-transparent pl-6 pr-0 text-xs font-bold text-slate-900 shadow-none outline-none placeholder:text-slate-400 focus:border-0 focus:ring-0"
                onChange={(event) => setTableSearch(event.target.value)}
                placeholder={leadPageCopy.searchPlaceholder}
                value={tableSearch}
              />
            </label>
            <select aria-label="영업 지역" className="h-9 min-w-0 rounded-md border border-slate-200 bg-white px-2 text-xs font-bold text-slate-950 outline-none focus:border-teal-300 focus:ring-2 focus:ring-teal-100" onChange={(event) => setRegionFilter(event.target.value)} value={regionFilter}>
              <option value="">영업 지역 전체</option>
              {regionOptions.map(([label, count]) => <option key={label} value={label}>{label} ({count.toLocaleString()})</option>)}
            </select>
            {regionFilter && dongOptions.length ? (
              <select aria-label="동·읍·면" className="h-9 min-w-0 rounded-md border border-slate-200 bg-white px-2 text-xs font-bold text-slate-950 outline-none focus:border-teal-300 focus:ring-2 focus:ring-teal-100" onChange={(event) => setDongFilter(event.target.value)} value={dongFilter}>
                <option value="">동·읍·면 전체</option>
                {dongOptions.map(([label, count]) => <option key={label} value={label}>{label} ({count.toLocaleString()})</option>)}
              </select>
            ) : null}
            <MultiSelectMenu allLabel="업종 전체" label="업종" onChange={setIndustryFilter} options={industryMenuOptions} selected={industryFilter} />
            <select aria-label="인허가일" className="h-9 min-w-0 rounded-md border border-slate-200 bg-white px-2 text-xs font-bold text-slate-950 outline-none focus:border-teal-300 focus:ring-2 focus:ring-teal-100" onChange={(event) => applyOpenDateChoice(event.target.value)} value={openDateChoice}>
              <option value="all">인허가일 전체</option>
              <optgroup label="기간">
                {PERMIT_PERIOD_OPTIONS.filter((option) => option.value !== "all").map((option) => <option key={option.value} value={`period:${option.value}`}>{option.label}</option>)}
              </optgroup>
              {openDateOptions.months.length ? <optgroup label="월별">{openDateOptions.months.slice(0, 12).map((month) => <option key={month.value} value={`month:${month.value}`}>{month.value} ({month.count.toLocaleString()})</option>)}</optgroup> : null}
              {openDateOptions.years.length ? <optgroup label="연도별">{openDateOptions.years.map((year) => <option key={year.value} value={`year:${year.value}`}>{year.value}년 ({year.count.toLocaleString()})</option>)}</optgroup> : null}
              <option value="missing">인허가일 미확인{openDateCoverageSummary.missing ? ` (${openDateCoverageSummary.missing.toLocaleString()})` : ""}</option>
              <option value="custom">직접 기간 입력</option>
            </select>
            <select aria-label="단계" className="h-9 min-w-0 rounded-md border border-slate-200 bg-white px-2 text-xs font-bold text-slate-950 outline-none focus:border-teal-300 focus:ring-2 focus:ring-teal-100" onChange={(event) => { setStatusFilter(event.target.value); if (event.target.value) setActionFilter(""); }} value={statusFilter}>
              <option value="">단계 전체</option><option value="검토 필요">검토 필요</option><option value="방문 대상">방문 대상</option><option value="DM 발송">DM 발송</option><option value="연락 완료">연락 완료</option><option value="미팅 예정">미팅 예정</option><option value="견적 요청">견적 요청</option><option value="견적 발송">견적 발송</option><option value={QUOTE_FOLLOW_UP_STATUS_FILTER}>견적 후속</option><option value="재연락 예정">재연락 예정</option>
            </select>
            <details className="relative col-span-2 w-full lg:w-auto"><summary className="flex h-9 cursor-pointer list-none items-center rounded-md border border-slate-200 bg-white px-2 text-xs font-bold text-slate-950" data-testid="lead-area-chip">{formatStoreAreaFilterLabel(areaFilter, areaUnit)}</summary><div className="static z-30 mt-1 w-full rounded-lg border border-slate-200 bg-white p-3 shadow-lg lg:absolute lg:right-0 lg:w-72"><StoreAreaRangeFilter knownCount={leads.filter((lead) => matchesStoreAreaFilter(lead.storeAreaSqm, { minSqm: 0.01 })).length} onChange={setAreaFilter} onUnitChange={setAreaUnit} unit={areaUnit} value={areaFilter} /></div></details>
            <button
              aria-expanded={showAdvancedFilters}
              className={`flex h-9 shrink-0 items-center justify-center gap-1 rounded-md border px-2.5 text-xs font-black ${advancedFilterCount ? "border-teal-600 bg-teal-50 text-teal-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
              onClick={() => setShowAdvancedFilters((value) => !value)}
              type="button"
            >
              <ListFilter className="h-3.5 w-3.5" />
              필터 더보기{advancedFilterCount ? ` · ${advancedFilterCount}` : ""}
              <ChevronDown className={`h-3.5 w-3.5 transition ${showAdvancedFilters ? "rotate-180" : ""}`} />
            </button>
          </div>
          {/* 12/28 대표 "문의한 내용은 어디서 보나": PC 리드 화면 맨 위에도 매장 문의(없으면 안 보임). */}
          <div className="scroll-mt-4" id="store-inquiries"><StoreInquiryList badgeOnly /></div>
          <LeadLinkReviewPanel />
          {openDateFilterMode === "custom" ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-black text-slate-500">인허가일</span>
              <input className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-bold text-slate-900" onChange={(event) => setOpenDateStart(event.target.value)} type="date" value={openDateStart} />
              <span className="text-xs font-bold text-slate-400">~</span>
              <input className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-bold text-slate-900" onChange={(event) => setOpenDateEnd(event.target.value)} type="date" value={openDateEnd} />
            </div>
          ) : null}
          <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="shrink-0 text-xs font-black text-slate-400">빠른 보기</span>
            {!isSalesLeadPage ? <LeadQuickFilterChip active={periodFilter === "today"} count={summary?.todayNew} label="오늘 신규" onClick={() => { setOpenDateFilterMode("all"); setPeriodFilter((value) => value === "today" ? "all" : "today"); }} /> : null}
            {isSalesLeadPage ? <LeadQuickFilterChip active={actionFilter === "오늘 문자"} count={visibleLeadSummary.call} label="오늘 문자" onClick={() => toggleActionChip("오늘 문자")} /> : null}
            {isSalesLeadPage ? <LeadQuickFilterChip active={actionFilter === "오늘 DM"} count={visibleLeadSummary.dm} label="오늘 DM" onClick={() => toggleActionChip("오늘 DM")} /> : null}
            {isSalesLeadPage ? <LeadQuickFilterChip active={statusFilter === "견적 요청"} count={summary?.quoteRequests} label="견적 요청" onClick={() => toggleStatusChip("견적 요청")} /> : null}
            {isSalesLeadPage ? <LeadQuickFilterChip active={statusFilter === QUOTE_FOLLOW_UP_STATUS_FILTER} count={summary?.quoteFollowUps} label="견적 후속" onClick={() => toggleStatusChip(QUOTE_FOLLOW_UP_STATUS_FILTER)} /> : null}
            <LeadQuickFilterChip active={gradeFilter === "A"} count={summary?.gradeA} label="A등급" onClick={() => setGradeFilter((value) => value === "A" ? "" : "A")} />
            <LeadQuickFilterChip active={hasPhoneOnly} count={summary?.hasPhone} label="휴대폰 있음" onClick={() => setHasPhoneOnly((value) => !value)} />
            <LeadQuickFilterChip active={hasInstagramOnly} label="인스타 있음" onClick={() => setHasInstagramOnly((value) => !value)} />
            <LeadQuickFilterChip active={uncontactedOnly} label="연락 안 한 곳" onClick={() => setUncontactedOnly((value) => !value)} />
            {storeSignupStatus ? <LeadQuickFilterChip active={storeSignupOnly} label="가입 · 첫 주문 전" onClick={() => setStoreSignupOnly((value) => !value)} /> : null}
            <LeadQuickFilterChip active={reminderOnly} label="리마인드" onClick={() => setReminderOnly((value) => !value)} />
            <LeadQuickFilterChip active={businessHoursFilter === "available"} label="지금 방문 가능" onClick={() => setBusinessHoursFilter((value) => value === "available" ? "" : "available")} />
            <LeadQuickFilterChip active={businessHoursFilter === "break"} label="오늘 브레이크" onClick={() => setBusinessHoursFilter((value) => value === "break" ? "" : "break")} />
            {hasActiveLeadFilters ? (
              <button className="ml-auto shrink-0 rounded-md px-2 py-1 text-xs font-black text-slate-500 hover:bg-slate-100 hover:text-slate-800" onClick={clearLeadFilters} type="button">
                필터 초기화
              </button>
            ) : null}
          </div>
          {showAdvancedFilters ? (
            <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3 text-xs font-bold text-slate-600 md:grid-cols-3">
              <div className="space-y-2">
                <p className="text-xs font-black text-slate-400">연락 수단</p>
                <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                  <label className="flex items-center gap-1.5"><input checked={hasTalktalkOnly} onChange={(event) => setHasTalktalkOnly(event.target.checked)} type="checkbox" />톡톡</label>
                  <label className="flex items-center gap-1.5"><input checked={hasEmailOnly} onChange={(event) => setHasEmailOnly(event.target.checked)} type="checkbox" />이메일</label>
                  <label className="flex items-center gap-1.5"><input checked={hasFaxOnly} onChange={(event) => setHasFaxOnly(event.target.checked)} type="checkbox" />팩스</label>
                </div>
                <select aria-label="카카오 상태" className="h-9 min-w-0 rounded-md border border-slate-200 bg-white px-2 text-xs font-bold text-slate-950 outline-none focus:border-teal-300 focus:ring-2 focus:ring-teal-100 w-full" onChange={(event) => setKakaoMatchFilter(event.target.value as typeof kakaoMatchFilter)} value={kakaoMatchFilter}>
                  <option value="">카카오 상태 전체</option>
                  <option value="matched_no_phone">연락처 없음 · 카카오 매칭됨</option>
                  <option value="unregistered">카카오 미등록</option>
                  <option value="needs_confirmation">확인 필요 · 상호명만</option>
                </select>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-black text-slate-400">우선순위</p>
                <select aria-label="추천 등급" className="h-9 min-w-0 rounded-md border border-slate-200 bg-white px-2 text-xs font-bold text-slate-950 outline-none focus:border-teal-300 focus:ring-2 focus:ring-teal-100 w-full" onChange={(event) => setGradeFilter(event.target.value)} value={gradeFilter}>
                  <option value="">추천 등급 전체</option><option value="A">A등급</option><option value="B">B등급</option><option value="C">C등급</option>
                </select>
                <select aria-label="다음 할 일" className="h-9 min-w-0 rounded-md border border-slate-200 bg-white px-2 text-xs font-bold text-slate-950 outline-none focus:border-teal-300 focus:ring-2 focus:ring-teal-100 w-full" onChange={(event) => { setActionFilter(event.target.value); if (event.target.value) setStatusFilter(""); }} value={actionFilter}>
                  <option value="">다음 할 일 전체</option>
                  {PERMIT_ACTION_OPTIONS.map((action) => <option key={action} value={action}>{action}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-black text-slate-400">함께 표시</p>
                <label className="flex items-center gap-1.5"><input checked={showOutsideSalesArea} onChange={(event) => setShowOutsideSalesArea(event.target.checked)} type="checkbox" />영업 지역 밖</label>
                <label className="flex items-center gap-1.5"><input checked={showExistingCustomers} onChange={(event) => setShowExistingCustomers(event.target.checked)} type="checkbox" />기존 거래처</label>
                <label className="flex items-center gap-1.5"><input checked={!excludeExcluded} onChange={(event) => setExcludeExcluded(!event.target.checked)} type="checkbox" />제외 처리한 리드</label>
                <label className="flex items-center gap-1.5"><input checked={showTemporaryOperations} onChange={(event) => setShowTemporaryOperations(event.target.checked)} type="checkbox" />임시 영업</label>
                <label className="flex items-center gap-1.5"><input checked={showClosedOrNonTarget} onChange={(event) => setShowClosedOrNonTarget(event.target.checked)} type="checkbox" />폐업·대상 외 업종 보기</label>
              </div>
            </div>
          ) : null}
        </div>

        {actionMessage ? <p aria-live="polite" className="mx-3 mt-3 rounded-md bg-teal-50 px-3 py-2 text-xs font-bold text-teal-800">{actionMessage}</p> : null}
        {bulkMessage ? <p aria-live="polite" className="mx-3 mt-3 rounded-md bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700">{bulkMessage}</p> : null}

        <div className="p-3">
          {loadState === "loading" ? (
            <LoadingState className="min-h-28 justify-center border-dashed bg-white" label="신규 리드와 영업 현황을 불러오는 중입니다..." />
          ) : loadState === "error" ? (
            <div className="rounded-md border border-dashed border-rose-200 bg-rose-50 p-6 text-center">
              <p className="text-sm font-bold text-rose-700">신규 리드를 불러오지 못했습니다.</p>
              <button className="maju-button-secondary mx-auto mt-3 h-9 justify-center px-3 text-xs" disabled={refreshingLeads} onClick={loadLeads} type="button">
                <RefreshCw className={`h-3.5 w-3.5 ${refreshingLeads ? "animate-spin" : ""}`} />
                다시 시도
              </button>
            </div>
          ) : !filteredLeads.length ? (
            <div className="rounded-md border border-dashed border-slate-200 bg-white p-8 text-center">
              <p className="text-sm font-bold text-slate-600">{favoriteOnly ? "즐겨찾기한 리드가 없습니다." : hasActiveLeadFilters ? "현재 조건에 맞는 리드가 없습니다." : "아직 등록된 신규 리드가 없습니다."}</p>
              <p className="mt-1 text-xs font-semibold text-slate-400">
                {hasActiveLeadFilters
                  ? openDateFilterMode !== "all"
                    ? `${openDateFilterLabel} 기준에 맞는 리드가 없습니다. 기간을 넓히거나 필터를 초기화하세요.`
                    : "검색어, 업종, 액션, 상태 조건을 줄이면 리드를 다시 확인할 수 있습니다."
                  : "사업자 인허가 데이터를 업로드하면 여기에 표시됩니다."}
              </p>
              {hasActiveLeadFilters ? (
                <button className="maju-button-secondary mx-auto mt-4 h-9 justify-center px-3 text-xs" onClick={clearLeadFilters} type="button">
                  필터 초기화
                </button>
              ) : null}
            </div>
          ) : viewMode === "map" ? (
            <div className="h-[65dvh] min-h-[420px] overflow-hidden rounded-lg border border-slate-200 sm:h-[560px]">
              <KakaoAddressMap mapClassName="h-full w-full rounded-none border-0" markers={mapLeadMarkers} onMarkerClick={(marker) => setSelectedLead(filteredLeads.find((lead) => lead.id === marker.id) || null)} showList={false} />
            </div>
          ) : (
            <div className="flex min-h-[420px] min-w-0 max-w-full flex-col overflow-hidden rounded-lg border border-slate-200 bg-white">
              <div className="shrink-0 divide-y divide-slate-100 border-b border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                      선택 {selectedLeads.length.toLocaleString()}곳
                    </span>
                    {selectedLeads.length ? (
                      <span className="flex flex-wrap items-center gap-1">
                        <span className="rounded-full bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-700 ring-1 ring-inset ring-teal-100">전화 {selectedLeadSummary.phone.toLocaleString()}</span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-slate-200">인스타 {selectedLeadSummary.instagram.toLocaleString()}</span>
                        <span className="rounded-full bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-700 ring-1 ring-inset ring-teal-100">견적 {selectedLeadSummary.quoteRequested.toLocaleString()}</span>
                      </span>
                    ) : null}
                    <button className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50" onClick={toggleAllVisibleLeads} type="button">
                      {allVisibleSelected ? "페이지 선택 해제" : "현재 페이지 선택"}
                    </button>
                    {selectedLeads.length ? <LeadBulkFetchControl leadIds={selectedLeads.map((lead) => lead.id)} onFinished={loadLeads} /> : null}
                    {selectedLeads.length ? <Button onClick={() => setDmQueueOpen(true)} title="고른 리드 중 인스타가 있는 곳의 DM 문구를 미리 만들어 둡니다(자동 발송 없음)." type="button" variant="outline"><Send className="h-3.5 w-3.5" />DM 준비함</Button> : null}
                    {dmQueueOpen ? <LeadDmQueue leads={selectedLeads} onAction={(lead, actionType, result, memo) => runLeadAction(lead, actionType, result, memo)} onClose={() => setDmQueueOpen(false)} /> : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <label className="flex h-9 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-500">
                      보기
                      <select
                        className="h-6 border-0 bg-transparent p-0 text-xs font-semibold text-slate-900 outline-none focus:ring-0"
                        onChange={(event) => setLeadPageSize(Number(event.target.value) as ListPageSize)}
                        value={leadPageSize}
                      >
                        {LIST_PAGE_SIZE_OPTIONS.map((size) => (
                          <option key={size} value={size}>
                            {size}개
                          </option>
                        ))}
                      </select>
                    </label>
                    <span className="rounded-full bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-500">
                      {leadPageStart.toLocaleString()}-{leadPageEnd.toLocaleString()} / {sortedLeads.length.toLocaleString()}곳
                    </span>
                    <button className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50" onClick={() => setShowMoreLeadColumns((current) => !current)} type="button">
                      {showMoreLeadColumns ? "핵심 컬럼만" : "컬럼 더보기"}
                    </button>
                    <button
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      disabled={leadPage <= 1}
                      onClick={() => setLeadPage((page) => Math.max(1, page - 1))}
                      type="button"
                    >
                      이전
                    </button>
                    <span className="text-xs font-semibold text-slate-400">
                      {leadPage.toLocaleString()} / {leadTotalPages.toLocaleString()}
                    </span>
                    <button
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      disabled={leadPage >= leadTotalPages}
                      onClick={() => setLeadPage((page) => Math.min(leadTotalPages, page + 1))}
                      type="button"
                    >
                      다음
                    </button>
                  </div>
                </div>
                {isSalesLeadPage && selectedLeads.length ? <div className="flex flex-wrap items-center gap-2 bg-slate-50/70 px-3 py-2">
                  <button
                    className="maju-button-secondary h-8 text-xs disabled:opacity-50"
                    disabled={!selectedLeads.length || Boolean(bulkActionBusy)}
                    onClick={() => void recordSelectedLeadActions("dm", "DM 발송")}
                    type="button"
                  >
                    {bulkActionBusy === "dm" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Instagram className="h-3.5 w-3.5" />}
                    DM 기록
                  </button>
                  <button
                    className="maju-button-secondary h-8 text-xs disabled:opacity-50"
                    disabled={!selectedLeads.length || Boolean(bulkActionBusy)}
                    onClick={() => void recordSelectedLeadActions("call", "전화 대상")}
                    type="button"
                  >
                    {bulkActionBusy === "call" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Phone className="h-3.5 w-3.5" />}
                    전화 기록
                  </button>
                  <button
                    className="maju-button-secondary h-8 text-xs disabled:opacity-50"
                    disabled={!selectedLeads.length || Boolean(bulkActionBusy)}
                    onClick={() => void recordSelectedLeadActions("quote", "견적 요청")}
                    type="button"
                  >
                    {bulkActionBusy === "quote" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileImage className="h-3.5 w-3.5" />}
                    견적 요청
                  </button>
                  {selectedLeads.length ? (
                    <label className="flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-xs font-black text-slate-500">
                      후속일
                      <input
                        className="h-6 w-[112px] border-0 bg-transparent p-0 text-xs font-bold text-slate-800 outline-none focus:ring-0"
                        disabled={Boolean(bulkActionBusy)}
                        onChange={(event) => setBulkNextActionDate(event.target.value)}
                        type="date"
                        value={bulkNextActionDate}
                      />
                    </label>
                  ) : null}
                  <button
                    className="maju-button-secondary h-8 text-xs disabled:opacity-50"
                    disabled={!selectedLeads.length || !bulkNextActionDate || Boolean(bulkActionBusy)}
                    onClick={() => void recordSelectedLeadActions("quote", "재연락 예정", "quoteFollowUp")}
                    type="button"
                  >
                    {bulkActionBusy === "quoteFollowUp" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarDays className="h-3.5 w-3.5" />}
                    재연락
                  </button>
                  <button className="maju-button-secondary h-8 text-xs disabled:opacity-50" disabled={!selectedLeads.length || Boolean(bulkActionBusy)} onClick={() => void copySelectedLeadOutboundList()} type="button">
                    <Copy className="h-3.5 w-3.5" />
                    영업 리스트 복사
                  </button>
                  <button className="maju-button-secondary h-8 text-xs disabled:opacity-50" disabled={!selectedLeadSummary.phone || Boolean(bulkActionBusy)} onClick={() => void copySelectedLeadContactList("phone")} type="button">
                    <Phone className="h-3.5 w-3.5" />
                    번호 복사
                  </button>
                  <button className="maju-button-secondary h-8 text-xs disabled:opacity-50" disabled={!selectedLeadSummary.instagram || Boolean(bulkActionBusy)} onClick={() => void copySelectedLeadContactList("instagram")} type="button">
                    <Instagram className="h-3.5 w-3.5" />
                    인스타 복사
                  </button>
                  <button className="maju-button-secondary h-8 text-xs disabled:opacity-50" disabled={!selectedLeads.length || Boolean(bulkActionBusy)} onClick={() => void copySelectedLeadDmScripts()} type="button">
                    <MessageCircle className="h-3.5 w-3.5" />
                    DM 문안
                  </button>
                  <button className="maju-button-secondary h-8 text-xs disabled:opacity-50" disabled={!selectedLeads.length || Boolean(bulkActionBusy)} onClick={downloadSelectedLeadCsv} type="button">
                    <Download className="h-3.5 w-3.5" />
                    CSV
                  </button>
                  <button className="rounded-md px-2 py-1 text-xs font-black text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50" disabled={!selectedLeadIds.length || Boolean(bulkActionBusy)} onClick={() => setSelectedLeadIds([])} type="button">
                    선택 해제
                  </button>
                </div> : null}
                {isSalesLeadPage && selectedLeads.length ? (
                  <p className="bg-slate-50/70 px-3 pb-2 text-xs font-bold text-slate-400">
                    선택한 리드는 현재 필터 화면 기준으로 처리됩니다. 전화·DM·견적·재연락 기록은 영업 이력에 저장됩니다.
                  </p>
                ) : null}
                {isSalesLeadPage && bulkActionBusy ? (
                  <LoadingState
                    className="!justify-start !rounded-none !border-x-0 !border-b-0 !bg-teal-50 !px-3 !py-2 !text-teal-700"
                    label={bulkActionBusy === "quote" ? "선택한 리드에 견적 요청을 기록하는 중입니다..." : bulkActionBusy === "quoteFollowUp" ? "견적 후속 일정을 기록하는 중입니다..." : "선택한 리드의 영업 이력을 저장하는 중입니다..."}
                  />
                ) : null}
              </div>
              <div className="h-[calc(100dvh-300px)] min-h-[60vh] min-w-0 w-full max-w-full overflow-x-auto overflow-y-auto overscroll-contain [contain:paint]">
              {/* 2026-10-25: 표 글자가 두 줄로 깨지지 않도록 칸은 내용 너비만큼 넓히고(w-max·nowrap) 좌우 스크롤로 봅니다. */}
              <table className={`w-max min-w-full border-separate border-spacing-0 whitespace-nowrap text-left text-sm [&_tbody_td]:py-1.5 ${showMoreLeadColumns ? "min-w-[1560px]" : "min-w-[1080px]"}`}>
                <thead className="sticky top-0 z-10 bg-slate-50/95 text-xs font-black text-slate-500 shadow-[0_1px_0_#e2e8f0] backdrop-blur">
                  <tr>
                    <th className="w-[40px] border-r border-slate-200 px-2 py-2">
                      <input
                        aria-label="현재 페이지 전체 선택"
                        checked={allVisibleSelected}
                        onChange={toggleAllVisibleLeads}
                        type="checkbox"
                      />
                    </th>
                    <LeadSortableHeader className="min-w-[240px]" label="거래처" sortKeyValue="businessName" />
                    <LeadSortableHeader
                      className="w-[150px]"
                      helpText="개업 신선도·업종 적합도·거리·리뷰·검색량·연락 가능성을 합산한 저장 점수입니다. 처음 누르면 높은 점수부터 정렬합니다."
                      label="우선순위"
                      sortKeyValue="priority"
                    />
                    <LeadSortableHeader className="w-[110px]" label="업종" sortKeyValue="industryPrimary" />
                    <LeadSortableHeader
                      className="w-[92px]"
                      helpText="공공데이터의 인허가 신청일입니다. 영업 리드는 이미 운영 중인 매장이라 값이 없을 수 있습니다."
                      label="개시일"
                      sortKeyValue="openDate"
                    />
                    {showMoreLeadColumns ? <LeadSortableHeader
                      className="w-[64px]"
                      helpText="신선도·업종 적합도·리뷰·연락처 확보 여부를 합산한 리드 등급입니다(A 85점↑ · B 70점↑ · C 55점↑). 거래처 매출등급과는 별개 기준입니다."
                      label="등급"
                      sortKeyValue="grade"
                    /> : null}
                    {showMoreLeadColumns ? <LeadSortableHeader className="w-[110px]" label="인스타" sortKeyValue="instagram" /> : null}
                    <LeadSortableHeader className="w-[118px]" label="전화" sortKeyValue="phone" />
                    <th className="w-[160px] border-r border-slate-200 px-3 py-2">최근 연락</th>
                    {showMoreLeadColumns ? <LeadSortableHeader
                      className="w-[110px] text-right"
                      helpText="네이버·카카오·구글에서 확보한 평점과 리뷰 수이며 영업 리드에서는 검색량 기반 매력도도 함께 표시합니다."
                      label="리뷰"
                      sortKeyValue="review"
                    /> : null}
                    {showMoreLeadColumns ? <LeadSortableHeader className="w-[110px]" label="다음 액션" sortKeyValue="nextAction" /> : null}
                    {showNearbyOnly && nearbyResult ? <th className="w-[80px] border-r border-slate-200 px-3 py-2 text-right">거리</th> : null}
                    <LeadSortableHeader className="w-[140px]" label="상태" sortKeyValue="status" />
                    <th className="w-[164px] px-3 py-2">작업</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedLeads.map((lead) => {
                    const tableAction = getPermitLeadTableAction(lead);
                    const quoteDraft = quoteDrafts[quoteDraftId(getPermitLeadQuoteSubject(lead))];
                    const tableActionLabel = tableAction.mode === "quote" && quoteDraft ? "이어 작성" : tableAction.label;
                    const selected = selectedLeadIds.includes(lead.id);
                    const confidence = getLeadConfidence(lead);
                    const instagramHandle = getLeadInstagramHandle(lead);
                    const instagramSearchUrl = getLeadInstagramSearchUrl(lead);
                    return (
                      <tr
                        className={`cursor-pointer bg-white transition hover:bg-slate-50 ${selected ? "bg-teal-50/40" : ""}`}
                        key={lead.id}
                        onClick={() => {
                          setSelectedLeadIntent(tableAction.intent);
                          setSelectedLead(lead);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            setSelectedLeadIntent(tableAction.intent);
                            setSelectedLead(lead);
                          }
                        }}
                        role="button"
                        tabIndex={0}
                      >
                        <td className="border-r border-slate-100 px-2 py-2">
                          <input
                            aria-label={`${lead.businessName} 선택`}
                            checked={selected}
                            onChange={() => toggleLeadSelection(lead.id)}
                            onClick={(event) => event.stopPropagation()}
                            type="checkbox"
                          />
                        </td>
                        <td className="min-w-[240px] max-w-[340px] border-r border-slate-100 px-3 py-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            {favorites.status === "ready" ? <LeadFavoriteButton
                              busy={favorites.busyLeadId === lead.id}
                              compact
                              leadName={lead.businessName}
                              onToggle={() => void favorites.toggle(lead.id)}
                              starred={favorites.favoriteIds.has(lead.id)}
                            /> : null}
                            <span
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${getPermitLeadType(lead) === "new" ? "lead-theme-new bg-[var(--lead-500)]" : "bg-emerald-500"}`}
                              title={`${PERMIT_LEAD_TYPE_LABEL[getPermitLeadType(lead)]} · ${PERMIT_LEAD_TYPE_DESCRIPTION[getPermitLeadType(lead)]}`}
                            />
                            <p className="truncate font-bold text-slate-950">{lead.businessName}</p>
                            <StoreSignupBadge state={storeSignupStatus?.leads[lead.id]} />
                            {lead.kakaoMatchMethod ? (
                              <span
                                className={`shrink-0 rounded-full px-1.5 py-0.5 text-xs font-black ${
                                  lead.kakaoMatchMethod === "name_only" && !lead.kakaoMatchConfirmed
                                    ? "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200"
                                    : "bg-teal-50 text-teal-700 ring-1 ring-inset ring-teal-100"
                                }`}
                                title={lead.kakaoMatchedAddress || "카카오 장소 매칭"}
                              >
                                {lead.kakaoMatchMethod === "name_only" && !lead.kakaoMatchConfirmed ? "카카오 확인 필요" : "카카오 지역 일치"}
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-0.5 truncate text-xs font-bold text-slate-500">{lead.address || "주소 확인 필요"}</p>
                          {showMoreLeadColumns ? (() => {
                            const tags = getPermitLeadRecommendationTags(lead, recommendTopIndustries).slice(0, 2);
                            return tags.length ? (
                              <div className="mt-0.5 flex flex-nowrap items-center gap-1 overflow-hidden">
                                {tags.map((tag) => (
                                  <span className="shrink-0 rounded-full bg-teal-50 px-1.5 py-0.5 text-xs font-semibold text-teal-700" key={tag}>
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            ) : null;
                          })() : null}
                        </td>
                        <td className="max-w-[150px] border-r border-slate-100 px-3 py-2">
                          <span className="inline-flex rounded-full bg-teal-50 px-2 py-0.5 text-xs font-bold text-teal-800" title={confidence.reasons.join(" · ") || "우선순위 근거 확인 필요"}>
                            {lead.visitNeeded ? "방문 필요" : leadPriorityBadge(lead).label}
                          </span>
                          {showMoreLeadColumns ? <p className="mt-1 truncate text-xs font-semibold text-slate-500" title={confidence.reasons.join(" · ") || "우선순위 근거 확인 필요"}>
                            {confidence.reasons[0] || "근거 확인 필요"}
                          </p> : null}
                        </td>
                        <td className="max-w-[110px] truncate border-r border-slate-100 px-3 py-2 font-bold text-slate-700" title={lead.industryEvidence ? `${lead.industrySource === "kakao" ? "카카오 기준" : "인허가 기준"} · ${lead.industryEvidence}` : undefined}>{lead.industryPrimary}{lead.industrySource === "permit" ? <span className="ml-1 text-xs font-medium text-slate-500">인허가</span> : null}</td>
                        <td className="whitespace-nowrap border-r border-slate-100 px-3 py-2 text-xs font-bold text-slate-600">
                          {getPermitLeadOpenDate(lead) ? (
                            <><span>{getPermitLeadOpenDate(lead)}</span><span className="ml-1 text-xs text-slate-400">{formatLeadOpenDateAge(getPermitLeadOpenDate(lead))}</span></>
                          ) : <span className="text-slate-300">미확인</span>}
                        </td>
                        {showMoreLeadColumns ? <td className="whitespace-nowrap border-r border-slate-100 px-3 py-2">
                          <Badge className={`px-1.5 py-0 text-xs ${permitGradeToneClassName(lead.grade, isPermitLeadUnscored(lead))}`}>{lead.grade || (isPermitLeadUnscored(lead) ? "채점 전" : "-")}</Badge>
                        </td> : null}
                        {showMoreLeadColumns ? <td className="whitespace-nowrap border-r border-slate-100 px-3 py-2">
                          <a
                            className={`inline-flex max-w-[96px] items-center gap-1 truncate rounded-full px-2 py-0.5 text-xs font-black transition ${
                              instagramHandle ? "bg-slate-100 text-slate-800 hover:bg-slate-200" : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                            }`}
                            href={instagramSearchUrl}
                            onClick={(event) => event.stopPropagation()}
                            rel="noreferrer"
                            target="_blank"
                            title={instagramHandle ? "인스타 프로필 열기" : "인스타 아이디 검색 필요 — 클릭하면 인스타그램 검색이 열립니다."}
                          >
                            <Instagram className="h-3 w-3 shrink-0" />
                            <span className="truncate">{instagramHandle || "검색 필요"}</span>
                          </a>
                        </td> : null}
                        <td className="whitespace-nowrap border-r border-slate-100 px-3 py-2 font-bold text-slate-700">
                          {lead.phone ? (
                            <a className="inline-flex rounded-md px-1 py-0.5 transition hover:bg-teal-50 hover:text-teal-700" href={`tel:${lead.phone.replace(/[^0-9+]/g, "")}`} onClick={(event) => event.stopPropagation()}>
                              {formatKoreanPhoneNumber(lead.phone)}
                            </a>
                          ) : (
                            "미확인"
                          )}
                        </td>
                        <td className="max-w-[160px] border-r border-slate-100 px-3 py-2 text-xs text-slate-600">
                          {lead.lastContactAt ? (
                            <><p className="font-bold text-slate-800">{new Date(lead.lastContactAt).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })} · {lead.lastContactChannel || "연락"}</p><p className="mt-0.5 truncate text-xs text-slate-400" title={lead.lastContactSummary}>{lead.lastContactSummary || "내용 없음"}</p></>
                          ) : <span className="font-semibold text-slate-300">연락 전</span>}
                        </td>
                        {showMoreLeadColumns ? <td className="whitespace-nowrap border-r border-slate-100 px-3 py-2 text-right">
                          {lead.rating || lead.reviewCount ? (
                            <>
                              <p className="font-black text-teal-700">{lead.rating ? `★${lead.rating.toFixed(1)}` : "평점 미확인"}</p>
                              <p className="mt-0.5 text-xs font-bold text-slate-400">
                                {lead.reviewCount ? `리뷰 ${lead.reviewCount.toLocaleString()}건` : "리뷰 미확인"}
                                {leadQualityMode === "keyword" && keywordVolumeOf(lead) > 0 ? ` · 매력도 ${businessAttractivenessOf(lead).toLocaleString()}` : ""}
                              </p>
                            </>
                          ) : leadQualityMode === "keyword" && keywordVolumeOf(lead) > 0 ? (
                            <p className="font-black text-teal-700">{businessAttractivenessOf(lead).toLocaleString()}점</p>
                          ) : (
                            <span className="font-bold text-slate-400">{leadQualityMode === "keyword" && keywordVolumeLoading ? "조회 중..." : "확인 필요"}</span>
                          )}
                        </td> : null}
                        {showMoreLeadColumns ? <td className="max-w-[110px] truncate border-r border-slate-100 px-3 py-2 font-bold text-slate-700">{displayLeadNextAction(lead)}</td> : null}
                        {showNearbyOnly && nearbyResult ? (
                          <td className="whitespace-nowrap border-r border-slate-100 px-3 py-2 text-right font-black text-teal-700">
                            {nearbyDistanceById.get(lead.id)?.toLocaleString() ?? "-"}km
                          </td>
                        ) : null}
                        <td className="border-r border-slate-100 px-3 py-2">
                          {(() => {
                            // 상태 배지를 한 줄로 유지하려고 부가 배지는 우선순위 1개만 보여줍니다(2026-08-24
                            // 피드백: "표 형식에 글들이 깨지거나 두줄로 보여 간결히 한줄로 보이게 만들어").
                            const extraBadge = lead.leadPeriod === "today"
                              ? { tone: "bg-emerald-50 text-emerald-700", label: PERMIT_PERIOD_BADGE_LABEL[lead.leadPeriod] }
                              : lead.status === "견적 발송"
                                ? { tone: "bg-teal-50 text-teal-700", label: "발송됨" }
                                : lead.status === "재연락 예정"
                                  ? { tone: "bg-amber-50 text-amber-700", label: "후속 예정" }
                                  : quoteDraft
                                    ? { tone: "bg-teal-50 text-teal-700", label: "초안 있음" }
                                    : null;
                            return (
                              <div className="flex flex-nowrap items-center gap-1 overflow-hidden">
                                {lead.isTemporaryOperationSuspected ? (
                                  <span className="shrink-0 truncate rounded-full bg-amber-100 px-2 py-0.5 text-xs font-black text-amber-800">{lead.status}</span>
                                ) : (
                                  <LeadStageSelect compact lead={lead} onAction={runLeadAction} />
                                )}
                                {extraBadge ? (
                                  <span className={`shrink-0 truncate rounded-full px-2 py-0.5 text-xs font-black ${extraBadge.tone}`}>{extraBadge.label}</span>
                                ) : null}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex flex-nowrap items-center justify-end gap-1">
                            <button
                              aria-label={`${lead.businessName} 관심 없음 · 숨김 처리`}
                              className="maju-icon-btn grid h-7 w-7 shrink-0 place-items-center rounded-md border border-slate-200 text-slate-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                              disabled={dismissingLeadId === lead.id}
                              onClick={async (event) => {
                                event.stopPropagation();
                                setDismissingLeadId(lead.id);
                                await runLeadAction(lead, "exclude", "제외");
                                setDismissingLeadId("");
                              }}
                              title="관심 없음 · 숨김 처리"
                              type="button"
                            >
                              {dismissingLeadId === lead.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <EyeOff className="h-3.5 w-3.5" />}
                            </button>
                            <button
                            className={`${tableAction.primary ? "maju-button-primary" : "maju-button-secondary"} h-7 shrink-0 justify-center whitespace-nowrap px-2 text-xs`}
                              onClick={(event) => {
                                event.stopPropagation();
                                if (tableAction.mode === "detail") {
                                  setSelectedLeadIntent(tableAction.intent);
                                  setSelectedLead(lead);
                                  return;
                                }
                                onOpenQuote?.(lead);
                              }}
                              type="button"
                            >
                              {tableActionLabel}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {selectedLead ? (
        <PermitLeadDetailPanel
          areaUnit={areaUnit}
          detailMode={detailMode}
          favorite={favorites}
          listType={leadQualityMode}
          listTab={workflowTab}
          lead={selectedLead}
          intent={selectedLeadIntent}
          onAction={runLeadAction}
          onClose={() => {
            if (detailMode === "page") {
              window.location.assign(withPermitLeadCompanyQuery(`/leads?type=${leadQualityMode}&tab=${workflowTab}`));
              return;
            }
            setSelectedLead(null);
            setSelectedLeadIntent("");
          }}
          onNext={() => {
            const next = sortedLeads.find((item) => item.id === selectedLeadNavigation.nextId);
            if (next) setSelectedLead(next);
          }}
          onPrevious={() => {
            const previous = sortedLeads.find((item) => item.id === selectedLeadNavigation.previousId);
            if (previous) setSelectedLead(previous);
          }}
          hasNext={Boolean(selectedLeadNavigation.nextId)}
          hasPrevious={Boolean(selectedLeadNavigation.previousId)}
          documentEntry={documentEntry}
          onConvert={convertToCustomer}
          onLeadUpdated={(updatedLead) => {
            setLeads((current) => current.map((item) => (item.id === updatedLead.id ? updatedLead : item)));
            setSelectedLead(updatedLead);
          }}
          onOpenQuote={onOpenQuote}
        />
      ) : null}
    </section>
  );
}

export type PermitLeadConvertResult = {
  customerId?: string;
  existingCustomer?: boolean;
  message?: string;
  ok: boolean;
  pricingAppliedCount?: number;
  pricingFailedCount?: number;
};

/** 리드 영업 결과·단계 저장 요청. 리드 목록 화면과 지도 상세 드로어가 같이 씁니다. */
export async function requestPermitLeadAction(
  lead: PermitLeadItem,
  actionType: PermitLeadActionKind,
  result?: string,
  memo?: string,
  followUpAt?: string
): Promise<PermitLeadActionResult> {
  try {
    const response = await fetchWithTimeout(
      withPermitLeadCompanyQuery(`/api/leads/permits/${lead.id}/action`),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actionType, followUpAt, result, memo })
      },
      12000
    );
    const payload = await response.json().catch(() => null);
    if (!response.ok) return { message: payload?.message || "처리에 실패했습니다.", ok: false };
    return { action: payload.action, ok: true, status: payload.status };
  } catch {
    return { message: "네트워크 오류로 처리하지 못했습니다.", ok: false };
  }
}

/** 리드 → 거래처 전환 요청(담당자 확인 포함). 리드 목록 화면과 지도 상세 드로어가 같이 씁니다. */
export async function requestPermitLeadConversion(lead: PermitLeadItem, confirm: (options: ConfirmOptions) => Promise<boolean>): Promise<PermitLeadConvertResult> {
  try {
    const previewResponse = await fetchWithTimeout(withPermitLeadCompanyQuery(`/api/leads/permits/${lead.id}/convert`), { cache: "no-store" }, 12000);
    const preview = previewResponse.ok ? await previewResponse.json().catch(() => null) : null;
    const territoryStaff = preview?.recommendation?.assignedStaffName as string | undefined;
    const leadStaff = preview?.leadStaff?.staffName as string | undefined;
    let assignedStaffMemberId = preview?.recommendation?.assignedStaffMemberId as string | undefined;
    if (leadStaff && territoryStaff && preview?.leadStaff?.staffMemberId !== assignedStaffMemberId) {
      // 확인 창은 부르는 화면(리드 목록·지도 상세)의 useConfirm을 받아 화면 안에 띄운다.
      const useTerritory = await confirm({
        title: "거래처 담당자 선택",
        body: `권역 기본 담당자: ${territoryStaff}\n리드 영업 담당자: ${leadStaff}\n\n권역 담당자로 전환하거나, 영업 담당자를 고를 수 있습니다.`,
        confirmLabel: `권역 담당자(${territoryStaff})로 전환`,
        cancelLabel: "영업 담당자 고르기",
        tone: "default"
      });
      if (!useTerritory) {
        if (!(await confirm({ title: "거래처 담당자 선택", body: `${leadStaff}님을 거래처 담당자로 선택할까요?`, confirmLabel: `${leadStaff}님으로 전환`, cancelLabel: "전환 취소", tone: "default" }))) return { ok: false, message: "전환을 취소했습니다." };
        assignedStaffMemberId = preview.leadStaff.staffMemberId;
      }
    }
    const response = await fetchWithTimeout(withPermitLeadCompanyQuery(`/api/leads/permits/${lead.id}/convert`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignedStaffMemberId, deliveryTerritoryId: preview?.recommendation?.territoryId })
    }, 15000);
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const message = payload?.message || "거래처 전환에 실패했습니다.";
      return {
        customerId: typeof payload?.customerId === "string" ? payload.customerId : undefined,
        existingCustomer: Boolean(payload?.existingCustomer),
        message,
        ok: false
      };
    }
    const successMessage = payload?.message || `${lead.businessName}을(를) 거래처로 전환했습니다.`;
    return {
      customerId: payload?.customerId,
      message: successMessage,
      ok: true,
      pricingAppliedCount: payload?.pricingAppliedCount,
      pricingFailedCount: payload?.pricingFailedCount
    };
  } catch {
    return { message: "네트워크 오류로 처리하지 못했습니다.", ok: false };
  }
}

/** 지도 화면에서 신규·영업 리드 상세를 거래처 상세처럼 옆 창으로 엽니다(대표 요청 10-29). */
export function PermitLeadDetailDrawer({
  areaUnit,
  hasNext,
  hasPrevious,
  lead,
  onClose,
  onConverted,
  onLeadChanged,
  onNext,
  onOpenQuote,
  onPrevious
}: {
  readonly areaUnit: StoreAreaUnit;
  /** CC-57: 이전/다음 리드 이동(지도 목록 순서). 안 주면 화살표는 꺼져 있다. */
  readonly hasNext?: boolean;
  readonly hasPrevious?: boolean;
  readonly onNext?: () => void;
  readonly onPrevious?: () => void;
  readonly lead: PermitLeadItem;
  readonly onClose: () => void;
  readonly onConverted?: (lead: PermitLeadItem, customerId?: string) => void;
  readonly onLeadChanged?: (lead: PermitLeadItem) => void;
  readonly onOpenQuote?: (lead: PermitLeadItem) => void;
}) {
  const { confirm, confirmDialog } = useConfirm();
  const [current, setCurrent] = useState(lead);
  useEffect(() => setCurrent(lead), [lead]);
  return (
    <>
    {confirmDialog}
    <PermitLeadDetailPanel
      areaUnit={areaUnit}
      detailMode="drawer"
      hasNext={hasNext}
      hasPrevious={hasPrevious}
      lead={current}
      onNext={onNext}
      onPrevious={onPrevious}
      onAction={async (target, actionType, result, memo, followUpAt) => {
        const outcome = await requestPermitLeadAction(target, actionType, result, memo, followUpAt);
        if (outcome.ok) {
          const updated = { ...target, status: outcome.status || target.status };
          setCurrent(updated);
          onLeadChanged?.(updated);
          if (actionType === "exclude") onClose();
        }
        return outcome;
      }}
      onClose={onClose}
      onConvert={async (target) => {
        const outcome = await requestPermitLeadConversion(target, confirm);
        if (outcome.ok) onConverted?.(target, outcome.customerId);
        return outcome;
      }}
      onLeadUpdated={(updated) => {
        setCurrent(updated);
        onLeadChanged?.(updated);
      }}
      onOpenQuote={onOpenQuote}
    />
    </>
  );
}

const NO_DOCUMENT_ENTRY: LeadDocumentEntryAccess = { canCreateQuote: false, canCreateSheet: false };

function PermitLeadDetailPanel({
  areaUnit = "pyeong",
  detailMode = "drawer",
  listType = "permit",
  listTab,
  documentEntry = NO_DOCUMENT_ENTRY,
  hasNext = false,
  hasPrevious = false,
  intent,
  lead,
  onAction,
  onClose,
  onConvert,
  onNext,
  onPrevious,
  onLeadUpdated,
  onOpenQuote,
  favorite
}: {
  readonly areaUnit?: StoreAreaUnit;
  /** 12/25: 목록이 ★ 상태를 가지고 있으면 넘겨 같은 상태를 쓴다. 없으면(지도 상세) 이 리드 하나만 읽는다. */
  readonly favorite?: ReturnType<typeof useLeadFavorites>;
  readonly detailMode?: "drawer" | "page";
  readonly listType?: "permit" | "keyword";
  readonly listTab?: LeadWorkflowTab;
  readonly documentEntry?: LeadDocumentEntryAccess;
  readonly hasNext?: boolean;
  readonly hasPrevious?: boolean;
  readonly intent?: PermitLeadActionIntent;
  readonly lead: PermitLeadItem;
  readonly onAction: (lead: PermitLeadItem, actionType: PermitLeadActionKind, result?: string, memo?: string, followUpAt?: string) => Promise<PermitLeadActionResult>;
  readonly onClose: () => void;
  readonly onConvert: (lead: PermitLeadItem) => Promise<{
    customerId?: string;
    existingCustomer?: boolean;
    message?: string;
    ok: boolean;
    pricingAppliedCount?: number;
    pricingFailedCount?: number;
  }>;
  readonly onNext?: () => void;
  readonly onPrevious?: () => void;
  readonly onLeadUpdated: (lead: PermitLeadItem) => void;
  readonly onOpenQuote?: (lead: PermitLeadItem) => void;
}) {
  const confidence = getLeadConfidence(lead);
  const ownFavorite = useLeadFavorites(favorite ? [] : [lead.id]);
  const leadFavorite = favorite || ownFavorite;
  // Esc로 상세를 닫고 목록으로 돌아갑니다(입력칸에서 쓰는 Esc는 각 입력칸이 먼저 처리).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) return;
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
  const [savedInstagramUrl, setSavedInstagramUrl] = useState(lead.instagramUrl || "");
  const [instagramDraft, setInstagramDraft] = useState(lead.instagramUrl || "");
  const [instagramSaveMessage, setInstagramSaveMessage] = useState("");
  const [instagramSaving, setInstagramSaving] = useState(false);
  const leadWithSavedInstagram = { ...lead, instagramUrl: savedInstagramUrl };
  const instagramHandle = getLeadInstagramHandle(leadWithSavedInstagram);
  const instagramUrl = getLeadInstagramSearchUrl(leadWithSavedInstagram);
  const instagramWebSearchUrl = getLeadInstagramWebSearchUrl(leadWithSavedInstagram);
  const fallbackPlaceLinks = buildPlaceSearchLinks({ address: lead.address, customerName: lead.businessName });
  const quoteSubject = useMemo<QuoteSubject>(
    () => ({
      address: lead.address,
      industry: lead.industryPrimary,
      instagramUrl: savedInstagramUrl,
      leadId: lead.id,
      name: lead.businessName,
      outboundNotes: buildOutboundItemNotes(lead.industryPrimary),
      phone: lead.phone,
      reviewCount: lead.reviewCount
    }),
    [lead, savedInstagramUrl]
  );
  const [copyMessage, setCopyMessage] = useState("");
  const [convertedCustomerId, setConvertedCustomerId] = useState("");
  const [matchedExistingCustomer, setMatchedExistingCustomer] = useState(false);
  const [pricingFailureMessage, setPricingFailureMessage] = useState("");
  const [converting, setConverting] = useState(false);
  const [conversionFailed, setConversionFailed] = useState(false);
  const [businessHoursDraft, setBusinessHoursDraft] = useState("");
  const [businessHoursSaving, setBusinessHoursSaving] = useState(false);
  const [businessHoursMessage, setBusinessHoursMessage] = useState("");
  const [businessNumberDraft, setBusinessNumberDraft] = useState(lead.businessNumber || "");
  const [businessNumberSaving, setBusinessNumberSaving] = useState(false);
  const [businessNumberMessage, setBusinessNumberMessage] = useState("");
  const [actionMemo, setActionMemo] = useState("");
  const [externalInfoMessage, setExternalInfoMessage] = useState("");
  const [externalInfoSaving, setExternalInfoSaving] = useState(false);
  const [kakaoMatchBusy, setKakaoMatchBusy] = useState<"apply_suggestion" | "reject_match" | "">("");
  const [externalSignals, setExternalSignals] = useState({
    googlePlaceUrl: lead.googlePlaceUrl || "",
    kakaoPlaceUrl: lead.kakaoPlaceUrl || "",
    keywordVolume: lead.keywordVolume,
    naverPlaceUrl: lead.naverPlaceUrl || "",
    rating: lead.rating,
    reviewCount: lead.reviewCount
  });
  const placeLinks = {
    googleMapUrl: externalSignals.googlePlaceUrl || fallbackPlaceLinks.googleMapUrl,
    kakaoPlaceUrl: externalSignals.kakaoPlaceUrl || fallbackPlaceLinks.kakaoPlaceUrl,
    naverPlaceUrl: externalSignals.naverPlaceUrl || fallbackPlaceLinks.naverPlaceUrl
  };
  const [quoteDraftSavedAt, setQuoteDraftSavedAt] = useState(() => readQuoteDraft(quoteSubject)?.savedAt || "");
  const [nextActionDate, setNextActionDate] = useState("");
  const [actionHistory, setActionHistory] = useState<PermitLeadActionItem[]>([]);
  const [historyState, setHistoryState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [historyVisibleCount, setHistoryVisibleCount] = useState(5);
  const [savingAction, setSavingAction] = useState("");
  const [detailActionMessage, setDetailActionMessage] = useState("");
  const [requestedContactChannel, setRequestedContactChannel] = useState<{ channel: LeadContactChannelTarget; requestId: number } | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [resultOpen, setResultOpen] = useState(Boolean(intent));
  const [detailTab, setDetailTab] = useState<"overview" | "delivery" | "sales" | "files" | "changes">("overview");
  const [deliveryHistory, setDeliveryHistory] = useState<Array<{
    id: string;
    createdAt: string;
    createdByName: string;
    memo: string;
    nextAction: string;
  }>>([]);
  const [deliveryHistoryState, setDeliveryHistoryState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [deliveryHistoryTruncated, setDeliveryHistoryTruncated] = useState(false);
  const deliveryHistoryRequestRef = useRef(0);
  const historySectionRef = useRef<HTMLDivElement>(null);
  const resultSectionRef = useRef<HTMLDivElement>(null);
  const intentGuide =
    intent === "call"
      ? { description: "통화 후 결과를 바로 남기면 리드 상태와 이력이 함께 갱신됩니다.", title: "추천 작업 · 통화 결과 기록" }
      : intent === "dm"
        ? { description: "DM 문안을 복사하거나 발송 결과를 남겨 다음 영업 대상과 섞이지 않게 관리합니다.", title: "추천 작업 · DM 발송 기록" }
        : intent === "followup"
          ? { description: "견적 발송 후 재연락일, 답변 내용, 방문 여부를 기록해 후속 누락을 줄입니다.", title: "추천 작업 · 견적 후속 관리" }
          : intent === "info"
            ? { description: "전화, 주소, 대표자, 인스타 등 부족한 정보를 확인하고 메모에 남긴 뒤 다음 액션을 정합니다.", title: "추천 작업 · 정보 보강" }
            : null;

  useEffect(() => {
    setExternalInfoMessage("");
    setInstagramDraft(lead.instagramUrl || "");
    setInstagramSaveMessage("");
    setSavedInstagramUrl(lead.instagramUrl || "");
    setHistoryOpen(false);
    setHistoryVisibleCount(5);
    setDetailActionMessage("");
    setBusinessHoursDraft("");
    setBusinessHoursMessage("");
    setBusinessNumberDraft(lead.businessNumber || "");
    setBusinessNumberMessage("");
    setResultOpen(Boolean(intent));
    setDetailTab("overview");
    setExternalSignals({
      googlePlaceUrl: lead.googlePlaceUrl || "",
      kakaoPlaceUrl: lead.kakaoPlaceUrl || "",
      keywordVolume: lead.keywordVolume,
      naverPlaceUrl: lead.naverPlaceUrl || "",
      rating: lead.rating,
      reviewCount: lead.reviewCount
    });
  }, [intent, lead.businessNumber, lead.googlePlaceUrl, lead.id, lead.instagramUrl, lead.kakaoPlaceUrl, lead.keywordVolume, lead.naverPlaceUrl, lead.rating, lead.reviewCount]);

  useEffect(() => {
    setConvertedCustomerId("");
    setMatchedExistingCustomer(false);
    setDeliveryHistory([]);
    setDeliveryHistoryState("idle");
    setDeliveryHistoryTruncated(false);
    deliveryHistoryRequestRef.current += 1;
  }, [lead.id]);

  useEffect(() => {
    const refreshQuoteDraftState = () => setQuoteDraftSavedAt(readQuoteDraft(quoteSubject)?.savedAt || "");
    refreshQuoteDraftState();
    window.addEventListener(QUOTE_DRAFT_UPDATED_EVENT, refreshQuoteDraftState);
    return () => window.removeEventListener(QUOTE_DRAFT_UPDATED_EVENT, refreshQuoteDraftState);
  }, [quoteSubject]);

  useEffect(() => {
    let cancelled = false;
    setHistoryState("loading");
    setActionHistory([]);

    fetchWithTimeout(withPermitLeadCompanyQuery(`/api/leads/permits/${lead.id}/actions?limit=50`), { cache: "no-store" }, 12000)
      .then((response) => response.json().then((payload) => ({ ok: response.ok, payload })))
      .then(({ ok, payload }) => {
        if (cancelled) return;
        if (!ok) {
          setHistoryState("error");
          return;
        }
        setActionHistory(Array.isArray(payload?.actions) ? payload.actions : []);
        setHistoryState("ready");
      })
      .catch(() => {
        if (!cancelled) setHistoryState("error");
      });

    return () => {
      cancelled = true;
    };
  }, [lead.id]);

  const linkedCustomerId = convertedCustomerId || lead.matchedCustomerId || "";

  const loadDeliveryHistory = useCallback(async () => {
    const requestId = deliveryHistoryRequestRef.current + 1;
    deliveryHistoryRequestRef.current = requestId;
    if (!linkedCustomerId) {
      setDeliveryHistory([]);
      setDeliveryHistoryState("idle");
      setDeliveryHistoryTruncated(false);
      return;
    }

    setDeliveryHistoryState("loading");
    const params = new URLSearchParams({ customerId: linkedCustomerId, noteType: "delivery" });
    const response = await fetchWithTimeout(withPermitLeadCompanyQuery(`/api/customer-operations?${params.toString()}`), { cache: "no-store" }, 12000).catch(() => null);
    if (requestId !== deliveryHistoryRequestRef.current) return;
    if (!response?.ok) {
      setDeliveryHistoryState("error");
      return;
    }

    const payload = (await response.json().catch(() => null)) as {
      notes?: Array<{ id: string; createdAt: string; createdByName: string; memo: string; nextAction: string }>;
      notesTruncated?: boolean;
    } | null;
    setDeliveryHistory(Array.isArray(payload?.notes) ? payload.notes : []);
    setDeliveryHistoryTruncated(Boolean(payload?.notesTruncated));
    setDeliveryHistoryState("ready");
  }, [linkedCustomerId]);

  useEffect(() => {
    if (detailMode !== "page" || detailTab !== "delivery") return;
    void loadDeliveryHistory();
  }, [detailMode, detailTab, loadDeliveryHistory]);

  function buildActionMemo(result: string, followUpDate = nextActionDate) {
    const parts = [
      `결과: ${result}`,
      instagramHandle ? `인스타: ${instagramHandle}` : "",
      followUpDate ? `다음 액션일: ${followUpDate}` : "",
      actionMemo.trim()
    ].filter(Boolean);
    return parts.join("\n");
  }

  async function saveInstagramProfile(valueOverride?: string) {
    setInstagramSaveMessage("");
    const draftValue = valueOverride ?? instagramDraft;
    const normalizedHandle = normalizeInstagramHandleValue(draftValue);
    const normalizedValue = normalizedHandle || draftValue.trim();
    if (draftValue.trim() && !normalizedHandle) {
      setInstagramSaveMessage("인스타 ID는 @아이디, 아이디, 또는 instagram.com/아이디 형태로 입력하세요.");
      return;
    }

    setInstagramSaving(true);
    try {
      const response = await fetchWithTimeout(
        withPermitLeadCompanyQuery(`/api/leads/permits/${lead.id}`),
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ instagramUrl: normalizedValue || null })
        },
        12000
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) throw new Error(payload?.message || "인스타 정보를 저장하지 못했습니다.");

      const updatedLead = payload.lead as PermitLeadItem | undefined;
      if (updatedLead) {
        onLeadUpdated(updatedLead);
        setSavedInstagramUrl(updatedLead.instagramUrl || "");
        setInstagramDraft(updatedLead.instagramUrl || "");
      } else {
        setSavedInstagramUrl(normalizedValue);
        setInstagramDraft(normalizedValue);
      }
      setInstagramSaveMessage(normalizedValue ? "인스타 ID를 저장했습니다." : "인스타 정보를 비웠습니다.");
      setHistoryOpen(true);
    } catch (error) {
      setInstagramSaveMessage(error instanceof Error ? error.message : "인스타 정보를 저장하지 못했습니다.");
    } finally {
      setInstagramSaving(false);
    }
  }

  async function saveBusinessNumber() {
    const normalizedValue = businessNumberDraft.replace(/[^0-9]/g, "");
    setBusinessNumberMessage("");
    if (normalizedValue && normalizedValue.length !== 10) {
      setBusinessNumberMessage("사업자등록번호 숫자 10자리를 입력해주세요.");
      return;
    }

    setBusinessNumberSaving(true);
    try {
      const response = await fetchWithTimeout(
        withPermitLeadCompanyQuery(`/api/leads/permits/${lead.id}`),
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ businessNumber: normalizedValue || null })
        },
        12000
      );
      const payload = (await response.json().catch(() => null)) as { lead?: PermitLeadItem; message?: string; ok?: boolean } | null;
      if (!response.ok || !payload?.ok || !payload.lead) {
        throw new Error(payload?.message || "사업자등록번호를 저장하지 못했습니다.");
      }
      onLeadUpdated(payload.lead);
      setBusinessNumberDraft(payload.lead.businessNumber || "");
      setBusinessNumberMessage(payload.lead.businessNumber ? "사업자등록번호를 저장했습니다." : "사업자등록번호를 비웠습니다.");
    } catch (error) {
      setBusinessNumberMessage(error instanceof Error ? error.message : "사업자등록번호를 저장하지 못했습니다.");
    } finally {
      setBusinessNumberSaving(false);
    }
  }

  async function recordAction(actionType: PermitLeadActionKind, result: string): Promise<boolean> {
    const followUpDate = needsVisitFollowUp(result) ? (nextActionDate || getDefaultVisitFollowUpDate()) : nextActionDate;
    if (followUpDate !== nextActionDate) setNextActionDate(followUpDate);
    const memo = buildActionMemo(result, followUpDate);
    setDetailActionMessage("");
    setSavingAction(result);
    const saved = await onAction(lead, actionType, result, memo, followUpDate || undefined);
    setSavingAction("");
    if (!saved.ok) {
      setDetailActionMessage(saved.message || "컨택 이력을 저장하지 못했습니다. 잠시 후 다시 시도해주세요.");
      return false;
    }
    if (actionType === "exclude") return false;

    const savedAction: PermitLeadActionItem = saved.action || {
      actionType,
      createdAt: new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }),
      id: `local-${Date.now()}`,
      memo,
      result
    };
    setActionHistory((items) => [savedAction, ...items]);
    setActionMemo("");
    setNextActionDate("");
    setHistoryState("ready");
    setHistoryOpen(true);
    setDetailActionMessage(`${result} 이력을 저장했습니다.`);
    if (result === "거래 시작") await convertLeadToCustomer();
    return true;
  }

  async function saveBusinessHours() {
    setBusinessHoursSaving(true);
    setBusinessHoursMessage("");
    try {
      const response = await fetch(`/api/leads/permits/${encodeURIComponent(lead.id)}/business-hours`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ quickInput: businessHoursDraft })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.message || "영업시간을 저장하지 못했습니다.");
      onLeadUpdated({ ...lead, businessHourIntervals: payload.intervals || [] });
      setBusinessHoursMessage("영업시간을 저장했습니다.");
    } catch (error) {
      setBusinessHoursMessage(error instanceof Error ? error.message : "영업시간을 저장하지 못했습니다.");
    } finally { setBusinessHoursSaving(false); }
  }

  async function convertLeadToCustomer() {
    setConverting(true);
    setConversionFailed(false);
    const result = await onConvert(lead);
    if (result.customerId) {
      setConvertedCustomerId(result.customerId);
      setMatchedExistingCustomer(Boolean(result.existingCustomer));
    } else if (!result.ok) {
      setConversionFailed(true);
      setDetailActionMessage("거래처 연결 실패 — 아래 버튼으로 다시 시도해 주세요.");
    }
    setPricingFailureMessage(result.pricingFailedCount ? result.message || "계약 단가 반영에 실패했습니다." : "");
    setConverting(false);
  }

  function focusMobileSection(section: "history" | "result") {
    setDetailTab("overview");
    if (section === "history") setHistoryOpen(true);
    else setResultOpen(true);
    window.requestAnimationFrame(() => {
      (section === "history" ? historySectionRef.current : resultSectionRef.current)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  async function recordQuoteRequest() {
    const saved = await recordAction("quote", "견적 요청");
    if (saved) onOpenQuote?.(lead);
  }

  async function recordQuoteSent() {
    const memo = quoteDraftSavedAt ? `견적 초안 저장본 기준 발송\n${actionMemo.trim()}`.trim() : buildActionMemo("견적 발송");
    setSavingAction("견적 발송");
    setDetailActionMessage("");
    const saved = await onAction(lead, "quote", "견적 발송", memo);
    setSavingAction("");
    if (!saved.ok) {
      setDetailActionMessage(saved.message || "견적 발송 이력을 저장하지 못했습니다.");
      return;
    }
    const savedAction: PermitLeadActionItem = saved.action || {
      actionType: "quote",
      createdAt: new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }),
      id: `local-${Date.now()}`,
      memo,
      result: "견적 발송"
    };
    setActionHistory((items) => [savedAction, ...items]);
    setActionMemo("");
    setNextActionDate("");
    setHistoryState("ready");
    setHistoryOpen(true);
    setDetailActionMessage("견적 발송 이력을 저장했습니다.");
  }

  async function recordQuoteFollowUp() {
    const memo = buildActionMemo("재연락 예정");
    setDetailActionMessage("");
    setSavingAction("재연락 예정");
    const saved = await onAction(lead, "quote", "재연락 예정", memo);
    setSavingAction("");
    if (!saved.ok) {
      setDetailActionMessage(saved.message || "재연락 예정 이력을 저장하지 못했습니다.");
      return;
    }
    const savedAction: PermitLeadActionItem = saved.action || {
      actionType: "quote",
      createdAt: new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }),
      id: `local-${Date.now()}`,
      memo,
      result: "재연락 예정"
    };
    setActionHistory((items) => [savedAction, ...items]);
    setActionMemo("");
    setNextActionDate("");
    setHistoryState("ready");
    setHistoryOpen(true);
    setDetailActionMessage("재연락 예정 이력을 저장했습니다.");
  }

  function openQuoteDraft() {
    onOpenQuote?.(lead);
  }

  async function copyDmScript() {
    setCopyMessage((await copyText(buildLeadDmScript(lead))) ? "인스타 DM 문안을 복사했습니다." : "복사 권한이 없어 문안을 직접 선택해 복사해주세요.");
  }

  async function copyInstagramHandle() {
    if (!instagramHandle) return;
    setInstagramSaveMessage((await copyText(instagramHandle)) ? `${instagramHandle} ID를 복사했습니다.` : "복사 권한이 없어 ID를 직접 선택해 복사해주세요.");
  }

  async function enrichExternalInfo() {
    setExternalInfoSaving(true);
    setExternalInfoMessage("");
    try {
      const response = await fetchWithTimeout(
        withPermitLeadCompanyQuery(`/api/leads/permits/${lead.id}/enrich`),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({})
        },
        20000
      );
      const payload = (await response.json().catch(() => null)) as PermitLeadEnrichResponse | null;
      if (!response.ok || !payload?.ok) {
        setExternalInfoMessage(payload?.message || "외부 정보 보강에 실패했습니다.");
        return;
      }

      const updatedLead = payload.lead;
      if (updatedLead) {
        const mergedLead = { ...lead, ...updatedLead } as PermitLeadItem;
        onLeadUpdated(mergedLead);
        setExternalSignals({
          googlePlaceUrl: updatedLead.googlePlaceUrl || externalSignals.googlePlaceUrl,
          kakaoPlaceUrl: updatedLead.kakaoPlaceUrl || externalSignals.kakaoPlaceUrl,
          keywordVolume: updatedLead.keywordVolume ?? externalSignals.keywordVolume,
          naverPlaceUrl: updatedLead.naverPlaceUrl || externalSignals.naverPlaceUrl,
          rating: updatedLead.rating ?? externalSignals.rating,
          reviewCount: updatedLead.reviewCount ?? externalSignals.reviewCount
        });
      }
      const confirmedSources = [
        payload.sources?.placeLinks ? "플레이스" : "",
        payload.sources?.googleReviews ? "리뷰/평점" : "",
        payload.sources?.keywordVolume ? "검색량" : ""
      ].filter(Boolean);
      setExternalInfoMessage(
        payload.message ||
          (confirmedSources.length
            ? `${confirmedSources.join(", ")} 정보를 확인했습니다.`
            : payload.persisted
              ? "외부 정보 확인 이력을 저장했습니다."
              : "외부 정보를 확인했지만 저장된 값은 없습니다.")
      );
      setHistoryState("ready");
    } catch {
      setExternalInfoMessage("외부 정보 보강 중 오류가 발생했습니다.");
    } finally {
      setExternalInfoSaving(false);
    }
  }

  async function updateKakaoMatch(action: "apply_suggestion" | "reject_match") {
    setKakaoMatchBusy(action);
    setExternalInfoMessage("");
    try {
      const response = await fetchWithTimeout(
        withPermitLeadCompanyQuery(`/api/leads/permits/${lead.id}/enrich`),
        { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) },
        12000
      );
      const payload = (await response.json().catch(() => null)) as { lead?: PermitLeadItem; message?: string; ok?: boolean } | null;
      if (!response.ok || !payload?.ok || !payload.lead) {
        setExternalInfoMessage(payload?.message || "카카오 매칭을 변경하지 못했습니다.");
        return;
      }
      onLeadUpdated(payload.lead);
      setExternalSignals((current) => ({
        ...current,
        kakaoPlaceUrl: payload.lead?.kakaoPlaceUrl || ""
      }));
      setExternalInfoMessage(payload.message || "카카오 매칭을 변경했습니다.");
    } catch {
      setExternalInfoMessage("카카오 매칭 변경 중 네트워크 오류가 발생했습니다.");
    } finally {
      setKakaoMatchBusy("");
    }
  }

  return (
    <div
      className={detailMode === "page" ? "fixed inset-0 z-40 flex bg-slate-50" : "fixed inset-0 z-40 flex justify-end bg-slate-950/45 lg:left-auto lg:w-[min(46vw,720px)] lg:bg-transparent"}
      onClick={detailMode === "page" ? undefined : onClose}
    >
      <div
        aria-label={`${lead.businessName} 리드 상세`}
        aria-modal={detailMode === "drawer" ? "true" : undefined}
        className={`relative h-full w-full overflow-y-auto bg-white ${detailMode === "page" ? "mx-auto max-w-[1440px]" : "border-l border-slate-200 shadow-2xl"}`}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
      >
        <div className="sticky top-0 z-20 flex items-start justify-between gap-2 border-b border-slate-200 bg-white/95 p-4 backdrop-blur">
          <div className="min-w-0">
            <span className="flex flex-wrap items-center gap-1.5">
              <Badge className={`px-1.5 py-0 text-xs ${permitGradeToneClassName(lead.grade, isPermitLeadUnscored(lead))}`}>{lead.grade ? `${lead.grade}등급` : isPermitLeadUnscored(lead) ? "채점 전" : "등급 미달"}</Badge>
              <span
                className={`rounded-full px-1.5 py-0.5 text-xs font-semibold ${
                  getPermitLeadType(lead) === "new" ? "lead-theme-new bg-[var(--lead-50)] text-[var(--lead-700)]" : "bg-emerald-50 text-emerald-700"
                }`}
                title={PERMIT_LEAD_TYPE_DESCRIPTION[getPermitLeadType(lead)]}
              >
                {PERMIT_LEAD_TYPE_LABEL[getPermitLeadType(lead)]}
              </span>
              <span className="text-xs font-semibold text-slate-500">{PERMIT_PERIOD_BADGE_LABEL[lead.leadPeriod]}</span>
              <span className="rounded-full bg-teal-50 px-1.5 py-0.5 text-xs font-black text-teal-700">{leadPriorityBadge(lead).label}</span>
              {/* 11/4: '영업 우선순위' 카드는 배지로 줄였습니다. 이유는 마우스를 올리면 보입니다. */}
              <span className="rounded-full bg-teal-50 px-1.5 py-0.5 text-xs font-black text-teal-700" title={[...confidence.reasons, ...lead.nextActionReasons].join("\n") || undefined}>우선순위 {confidence.score}점 · {confidence.label}</span>
              {getPermitLeadRecommendationTags(lead).slice(0, 3).map((tag) => <span className="rounded-full bg-white px-1.5 py-0.5 text-xs font-bold text-teal-800 ring-1 ring-inset ring-teal-200" key={tag}>{tag}</span>)}
              {getPermitLeadOpenDate(lead) ? <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-600">{formatLeadOpenDateAge(getPermitLeadOpenDate(lead))}</span> : null}
              {lead.kakaoMatchMethod ? (
                <span className={`rounded-full px-1.5 py-0.5 text-xs font-bold ${
                  lead.kakaoMatchMethod === "name_only" && !lead.kakaoMatchConfirmed
                    ? "bg-amber-50 text-amber-800"
                    : "bg-teal-100 text-teal-800"
                }`}>
                  {lead.kakaoMatchMethod === "name_only" && !lead.kakaoMatchConfirmed
                    ? "카카오 매칭 · 상호명만(확인 필요)"
                    : "카카오 매칭 · 지역 일치"}
                </span>
              ) : null}
            </span>
            <div className="mt-1 flex min-w-0 items-center gap-2">
              {leadFavorite.status === "ready" ? <LeadFavoriteButton busy={leadFavorite.busyLeadId === lead.id} compact leadName={lead.businessName} onToggle={() => void leadFavorite.toggle(lead.id)} starred={leadFavorite.favoriteIds.has(lead.id)} /> : null}
              <h3 className="min-w-0 truncate text-lg font-black text-slate-950">{lead.businessName}</h3>
              {/* 11/4: 지도 오른쪽 목록처럼 상호명 옆에 지도 바로가기(카카오·네이버·구글). */}
              <span className="flex shrink-0 items-center gap-1"><PlaceLinkBadges places={{ google: placeLinks.googleMapUrl, kakao: placeLinks.kakaoPlaceUrl, naver: placeLinks.naverPlaceUrl }} /></span>
            </div>
            <p className="mt-0.5 truncate text-xs font-bold text-slate-500">
              {lead.industryPrimary}
              {lead.permitStatus ? ` · ${lead.permitStatus}` : ""}
              {getPermitLeadOpenDate(lead) ? ` · 인허가 ${getPermitLeadOpenDate(lead)}` : ""}
              {formatStoreArea(lead.storeAreaSqm, areaUnit) ? ` · 면적 ${formatStoreArea(lead.storeAreaSqm, areaUnit)}` : ""}
            </p>
            <div className="mt-2">
              <LeadStageSelect lead={lead} onAction={onAction} />
            </div>
            <LeadRouteStopButton leadId={lead.id} />
            {linkedCustomerId ? (
              <a
                className="maju-button-secondary mt-2 inline-flex min-h-11 items-center"
                href={withPermitLeadCompanyQuery(`/crm/timeline?section=ledger&customerId=${encodeURIComponent(linkedCustomerId)}`)}
              >
                연결된 거래처 보기
              </a>
            ) : null}
          </div>
          <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
            <button aria-label="이전 매장" className="maju-button-secondary h-8 px-2 text-xs" disabled={!hasPrevious} onClick={onPrevious} type="button"><ArrowLeft className="h-4 w-4" /></button>
            <button aria-label="다음 매장" className="maju-button-secondary h-8 px-2 text-xs" disabled={!hasNext} onClick={onNext} type="button"><ArrowRight className="h-4 w-4" /></button>
            {detailMode === "drawer" ? (
              <a aria-label="새 페이지에서 열기" className="maju-button-secondary h-8 px-2 text-xs" href={withPermitLeadCompanyQuery(`/leads/${encodeURIComponent(lead.id)}?type=${listType}${listTab ? `&tab=${listTab}` : ""}`)} title="새 페이지에서 열기">
                <ExternalLink className="h-4 w-4" />
              </a>
            ) : null}
            <button aria-label="목록으로 돌아가기" className="maju-button-secondary h-8 px-2 text-xs" onClick={onClose} title="목록으로 (Esc · 뒤로가기)" type="button">
              <X className="h-4 w-4" />
              목록
            </button>
          </div>
        </div>

        {detailMode === "page" ? (
          <nav aria-label="매장 상세 탭" className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-4" role="tablist">
            {([
              ["overview", "개요"],
              ["delivery", "배송 기록"],
              ["sales", "영업 기록"],
              ["files", "파일"],
              ["changes", "수정 기록"]
            ] as const).map(([key, label]) => (
              <TabButton
                aria-controls={detailTab === key ? `lead-detail-${key}` : undefined}
                selected={detailTab === key}
                id={`lead-tab-${key}`}
                key={key}
                onClick={() => setDetailTab(key)}
                role="tab"
                type="button"
              >
                {label}
              </TabButton>
            ))}
          </nav>
        ) : null}
        <div aria-labelledby={detailMode === "page" ? "lead-tab-overview" : undefined} className={`${detailMode === "page" && detailTab !== "overview" ? "hidden" : ""} space-y-3 p-4 pb-24 sm:pb-4`} id="lead-detail-overview" role={detailMode === "page" ? "tabpanel" : undefined}>
          {detailActionMessage ? (
            <p aria-live="polite" className={`rounded-lg px-3 py-2 text-xs font-bold ${detailActionMessage.includes("저장했습니다") ? "bg-teal-50 text-teal-800" : "bg-rose-50 text-rose-700"}`}>
              {detailActionMessage}
            </p>
          ) : null}
          <div aria-label="연락 채널 바로가기" className="flex flex-wrap items-stretch justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2">
            <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
              {([
                ["visit", "방문", lead.address, Boolean(lead.address), false],
                ["contact", "연락처", isMobilePhoneNumber(lead.phone) ? formatKoreanPhoneNumber(lead.phone) : "", isMobilePhoneNumber(lead.phone), false],
                ["kakao", "카톡", lead.phone ? formatKoreanPhoneNumber(lead.phone) : "", true, false],
                ["instagram", "인스타 DM", lead.instagramUrl || "", true, true],
                ["talktalk", "네이버 톡톡", lead.naverTalktalkUrl || "", true, true],
                ["email", "이메일", lead.email || "", true, true],
                ["fax", "팩스", lead.fax ? formatKoreanPhoneNumber(lead.fax) : "", true, true]
              ] as Array<[LeadContactChannelTarget, string, string, boolean, boolean]>).map(([channel, label, value, available, editable]) => {
                const content = (
                  <>
                    <span className="block text-xs font-black text-slate-900">{label}</span>
                    <span className={`block max-w-32 truncate text-xs font-bold ${value ? "text-slate-600" : editable ? "text-teal-700" : "text-slate-400"}`}>
                      {value || (editable ? "[입력]" : <span aria-hidden="true">&nbsp;</span>)}
                    </span>
                  </>
                );
                return available ? (
                  <button
                    className="min-h-11 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left hover:border-teal-400 hover:bg-teal-50"
                    key={channel}
                    onClick={() => setRequestedContactChannel({ channel, requestId: Date.now() })}
                    type="button"
                  >
                    {content}
                  </button>
                ) : (
                  <div aria-disabled="true" className="min-h-11 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left opacity-60" key={channel}>
                    {content}
                  </div>
                );
              })}
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-1.5 sm:flex">
              <PermitLeadActionRailButton
                disabled={!lead.phone || Boolean(savingAction)}
                icon={Phone}
                label="전화"
                loading={savingAction === "통화 성공"}
                onClick={() => void recordAction("call", "통화 성공")}
                primary={intent === "call"}
              />
              <PermitLeadActionRailButton icon={Instagram} label="DM 문구" onClick={() => void copyDmScript()} primary={intent === "dm"} />
              {onOpenQuote ? <PermitLeadActionRailButton icon={FileImage} label="견적" onClick={openQuoteDraft} primary={intent === "followup"} /> : null}
              <PermitLeadActionRailButton
                disabled={converting || Boolean(convertedCustomerId)}
                icon={UserCheck}
                label={convertedCustomerId ? (matchedExistingCustomer ? "기존 거래처" : "전환 완료") : conversionFailed ? "거래처 연결 다시 시도" : "거래처 전환"}
                loading={converting}
                onClick={() => void convertLeadToCustomer()}
              />
            </div>
          </div>

          <LeadStoreSignupPanel leadId={lead.id} />

          <LeadContactChannelsPanel lead={lead} onAction={onAction} onLeadUpdated={onLeadUpdated} requestedChannel={requestedContactChannel} />

          {convertedCustomerId ? (
            <div className="rounded-lg border border-teal-200 bg-teal-50/50 p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-black text-slate-950">{matchedExistingCustomer ? "기존 거래처 정보 이어서 보완" : "거래처 등록 이어서 완료"}</p>
                  <p className="mt-1 text-xs font-semibold leading-5 text-slate-600">
                    {[
                      !lead.businessNumber ? "사업자등록번호" : "",
                      !lead.representativeName ? "대표자명" : "",
                      !lead.phone ? "연락처" : "",
                      !lead.address ? "배송주소" : ""
                    ].filter(Boolean).length
                      ? `기본정보 보완 필요 · ${[
                          !lead.businessNumber ? "사업자등록번호" : "",
                          !lead.representativeName ? "대표자명" : "",
                          !lead.phone ? "연락처" : "",
                          !lead.address ? "배송주소" : ""
                        ].filter(Boolean).join(", ")}`
                      : matchedExistingCustomer
                        ? "동일한 거래처가 이미 등록되어 있습니다. 기존 원장에서 정보와 첨부자료를 확인하세요."
                        : "리드의 기본정보를 거래처 원장에 반영했습니다."}
                  </p>
                </div>
                <a className="maju-button-primary h-9 justify-center px-3 text-xs" href={withPermitLeadCompanyQuery(`/crm/timeline?section=ledger&customerId=${encodeURIComponent(convertedCustomerId)}`)}>
                  원장 정보 편집
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              <div className="mt-3">
                <CustomerAttachmentUploadPanel customerId={convertedCustomerId} customerName={lead.businessName} />
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                <div className="rounded-lg bg-white px-3 py-2"><p className="text-xs font-black text-slate-400">배송지</p><p className="mt-1 text-xs font-bold text-slate-800">{lead.address || "주소 확인 필요"}</p></div>
                <div className="rounded-lg bg-white px-3 py-2"><p className="text-xs font-black text-slate-400">권역</p><p className="mt-1 text-xs font-bold text-slate-800">주소 기준 추천 후 사용자 확인</p></div>
                <div className="rounded-lg bg-white px-3 py-2"><p className="text-xs font-black text-slate-400">오늘 코스</p><p className="mt-1 text-xs font-bold text-slate-800">미반영 · 지도에서 배정</p></div>
              </div>
              <a className="maju-button-secondary mt-2 h-9 w-full justify-center text-xs" href={withPermitLeadCompanyQuery(`/map?view=customers&customerId=${encodeURIComponent(convertedCustomerId)}`)}>
                배송지·권역·코스 바로 확인
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              {pricingFailureMessage ? (
                <p
                  className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold leading-5 text-amber-800"
                  role="alert"
                >
                  {pricingFailureMessage}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-black text-slate-950">인스타</p>
              <div className="flex shrink-0 gap-1.5">
                <a className="maju-button-secondary h-8 px-2 text-xs" href={instagramUrl} rel="noreferrer" target="_blank"><Instagram className="h-3.5 w-3.5" />열기</a>
                {!instagramHandle ? <a className="maju-button-secondary h-8 px-2 text-xs" href={instagramWebSearchUrl} rel="noreferrer" target="_blank" title="상호명·지역으로 인스타 계정을 웹에서 찾습니다."><Search className="h-3.5 w-3.5" />웹 검색</a> : <button className="maju-button-secondary h-8 px-2 text-xs" onClick={() => void copyInstagramHandle()} type="button"><Copy className="h-3.5 w-3.5" />ID 복사</button>}
              </div>
            </div>
            <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
              <input
                aria-label="인스타 아이디"
                className="h-9 min-w-0 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-900 outline-none placeholder:text-slate-400 focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                onChange={(event) => setInstagramDraft(event.target.value)}
                placeholder="@아이디 또는 instagram.com/아이디"
                value={instagramDraft}
              />
              <button className="maju-button-primary h-9 justify-center px-3 text-xs disabled:opacity-50" disabled={instagramSaving || instagramDraft.trim() === savedInstagramUrl.trim()} onClick={() => void saveInstagramProfile()} type="button">
                {instagramSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                저장
              </button>
            </div>
            <InstagramCandidateFinder
              address={lead.address}
              businessName={lead.businessName}
              leadId={lead.id}
              onPaste={(value) => {
                const handle = normalizeInstagramHandleValue(value);
                setInstagramDraft(handle || value);
                if (!handle) setInstagramSaveMessage("인스타 링크나 @아이디가 아닌 것 같아요. 확인 후 저장하세요.");
              }}
              onPick={(handle) => {
                setInstagramDraft(`@${handle}`);
                void saveInstagramProfile(`@${handle}`);
              }}
              saving={instagramSaving}
            />
            {instagramSaveMessage ? <p className="mt-2 text-xs font-bold text-teal-700">{instagramSaveMessage}</p> : null}
            {copyMessage ? <p className="mt-2 text-xs font-bold text-teal-700">{copyMessage}</p> : null}
          </div>

          {intentGuide ? (
            <div className="rounded-lg border border-teal-100 bg-teal-50/70 p-3">
              <p className="text-sm font-black text-teal-950">{intentGuide.title}</p>
              <p className="mt-1 text-xs font-semibold leading-5 text-teal-800">{intentGuide.description}</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {intent === "call" ? (
                  <>
                    <button className="maju-button-primary h-8 justify-center text-xs" disabled={!lead.phone || Boolean(savingAction)} onClick={() => void recordAction("call", "통화 성공")} type="button">
                      {savingAction === "통화 성공" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Phone className="h-3.5 w-3.5" />}
                      통화 성공
                    </button>
                    <button className="maju-button-secondary h-8 justify-center text-xs" disabled={!lead.phone || Boolean(savingAction)} onClick={() => void recordAction("call", "부재중")} type="button">
                      {savingAction === "부재중" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Phone className="h-3.5 w-3.5" />}
                      부재중
                    </button>
                  </>
                ) : null}
                {intent === "dm" ? (
                  <>
                    <button className="maju-button-primary h-8 justify-center text-xs" disabled={Boolean(savingAction)} onClick={() => void recordAction("dm", "DM 발송")} type="button">
                      {savingAction === "DM 발송" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MessageCircle className="h-3.5 w-3.5" />}
                      DM 발송
                    </button>
                    <button className="maju-button-secondary h-8 justify-center text-xs" disabled={Boolean(savingAction)} onClick={() => void copyDmScript()} type="button">
                      <Copy className="h-3.5 w-3.5" />
                      문안 복사
                    </button>
                  </>
                ) : null}
                {intent === "followup" ? (
                  <>
                    <label className="col-span-2 text-xs font-black text-teal-900">
                      재연락일
                      <input
                        className="mt-1 h-8 w-full rounded-lg border border-teal-200 bg-white px-3 text-xs font-bold text-slate-800 outline-none transition focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
                        onChange={(event) => setNextActionDate(event.target.value)}
                        type="date"
                        value={nextActionDate}
                      />
                    </label>
                    <button className="maju-button-primary h-8 justify-center text-xs disabled:opacity-50" disabled={!nextActionDate || Boolean(savingAction)} onClick={() => void recordQuoteFollowUp()} type="button">
                      {savingAction === "재연락 예정" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarDays className="h-3.5 w-3.5" />}
                      재연락 예정
                    </button>
                    <button className="maju-button-secondary h-8 justify-center text-xs" disabled={Boolean(savingAction)} onClick={() => void recordAction("visit", "다음 방문")} type="button">
                      {savingAction === "다음 방문" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MapPin className="h-3.5 w-3.5" />}
                      방문 예정
                    </button>
                  </>
                ) : null}
                {intent === "info" ? (
                  <>
                    <button className="maju-button-primary h-8 justify-center text-xs" disabled={Boolean(savingAction)} onClick={() => void recordAction("hold", "보류")} type="button">
                      {savingAction === "보류" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CircleSlash className="h-3.5 w-3.5" />}
                      보류 기록
                    </button>
                    {onOpenQuote ? (
                      <button className="maju-button-secondary h-8 justify-center text-xs" onClick={openQuoteDraft} type="button">
                        <FileImage className="h-3.5 w-3.5" />
                        견적 초안
                      </button>
                    ) : null}
                  </>
                ) : null}
              </div>
              {intent === "followup" && !nextActionDate ? (
                <p className="mt-2 text-xs font-semibold text-teal-700">재연락일을 선택하면 바로 후속 기록을 남길 수 있습니다.</p>
              ) : null}
            </div>
          ) : null}

          <div className="rounded-lg border border-slate-200 bg-white p-3">
            {/* 11/4: 지도 링크는 상호 옆 K·N·G로 옮기고, 의미 없던 '이력 기록' 버튼은 뺐습니다. */}
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-black text-slate-950">외부 정보</p>
              <button className="maju-button-secondary h-8 px-2.5 text-xs" disabled={externalInfoSaving} onClick={() => void enrichExternalInfo()} type="button">
                {externalInfoSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                {externalInfoSaving ? "불러오는 중" : "불러오기"}
              </button>
            </div>
            <p className="mt-1 text-xs font-semibold text-slate-600">
              {[
                externalSignals.reviewCount ? `리뷰 ${externalSignals.reviewCount.toLocaleString()}개` : "",
                externalSignals.rating ? `평점 ${externalSignals.rating.toLocaleString()}` : "",
                externalSignals.keywordVolume ? `검색량 ${externalSignals.keywordVolume.toLocaleString()}` : "",
                externalSignals.naverPlaceUrl || externalSignals.kakaoPlaceUrl || externalSignals.googlePlaceUrl ? "플레이스 연결됨" : ""
              ].filter(Boolean).join(" · ") || "아직 불러온 정보가 없습니다."}
            </p>
            {lead.kakaoMatchMethod ? (
              <div className={`mt-2 rounded-lg border p-2.5 ${
                lead.kakaoMatchMethod === "name_only" && !lead.kakaoMatchConfirmed
                  ? "border-amber-200 bg-amber-50/70"
                  : "border-teal-100 bg-teal-50/60"
              }`}>
                <p className="text-xs font-black text-slate-900">
                  {lead.kakaoMatchedName || lead.businessName}
                </p>
                <p className="mt-0.5 text-xs font-semibold text-slate-600">
                  {lead.kakaoMatchedAddress || "매칭 주소 확인 필요"}
                  {typeof lead.kakaoMatchDistanceM === "number" ? ` · 약 ${lead.kakaoMatchDistanceM.toLocaleString()}m` : ""}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {lead.kakaoMatchMethod === "name_only" && !lead.kakaoMatchConfirmed && lead.kakaoPhoneSuggestion ? (
                    <button
                      className="maju-button-primary h-8 justify-center px-2.5 text-xs"
                      disabled={Boolean(kakaoMatchBusy)}
                      onClick={() => void updateKakaoMatch("apply_suggestion")}
                      type="button"
                    >
                      {kakaoMatchBusy === "apply_suggestion" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                      전화 {lead.kakaoPhoneSuggestion} 반영
                    </button>
                  ) : null}
                  <button
                    className="maju-button-secondary h-8 justify-center px-2.5 text-xs text-rose-700"
                    disabled={Boolean(kakaoMatchBusy)}
                    onClick={() => void updateKakaoMatch("reject_match")}
                    type="button"
                  >
                    {kakaoMatchBusy === "reject_match" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CircleSlash className="h-3.5 w-3.5" />}
                    매칭 해제
                  </button>
                </div>
              </div>
            ) : null}
            {externalInfoMessage ? <p className="mt-2 rounded-md bg-slate-50 px-2 py-1.5 text-xs font-bold text-slate-600">{externalInfoMessage}</p> : null}
          </div>

          {documentEntry.canCreateQuote || documentEntry.canCreateSheet ? (
            <div className="rounded-lg border border-teal-100 bg-white p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-black text-slate-950">정식 영업 문서</p>
                  <p className="mt-1 text-xs font-semibold text-slate-500">작성·게시 후 별도로 전달해야 합니다.</p>
                </div>
                <FileImage className="h-4 w-4 shrink-0 text-teal-600" />
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {documentEntry.canCreateSheet ? (
                  <a className="maju-button-secondary min-h-11 justify-center text-xs" href={withPermitLeadCompanyQuery(leadDocumentEntryHref("sheet", lead.id))}>
                    단가표 만들기
                  </a>
                ) : null}
                {documentEntry.canCreateQuote ? (
                  <a className="maju-button-primary min-h-11 justify-center text-xs" href={withPermitLeadCompanyQuery(leadDocumentEntryHref("quote", lead.id))}>
                    견적서 만들기
                  </a>
                ) : null}
              </div>
            </div>
          ) : null}

          {onOpenQuote ? <div className="rounded-lg border border-teal-100 bg-white p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-black text-slate-950">현장 임시 견적</p>
                <p className="mt-1 text-xs font-semibold text-slate-500">빠른 상담용 기존 리드 견적입니다.</p>
              </div>
              <FileImage className="h-4 w-4 shrink-0 text-teal-600" />
            </div>
            <div className="mt-3 grid grid-cols-[1fr_auto] items-center gap-2 rounded-lg bg-slate-50 px-3 py-2">
              <span className="min-w-0 text-xs font-bold text-slate-600">
                {quoteDraftSavedAt
                  ? `초안 저장됨 · ${new Date(quoteDraftSavedAt).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" })}`
                  : "아직 저장된 견적 초안이 없습니다."}
              </span>
              <button className="maju-button-primary h-8 justify-center px-2.5 text-xs" onClick={openQuoteDraft} type="button">
                {quoteDraftSavedAt ? "이어 작성" : "초안 작성"}
              </button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button className="maju-button-secondary h-8 justify-center text-xs" disabled={Boolean(savingAction)} onClick={() => void recordQuoteRequest()} type="button">
                {savingAction === "견적 요청" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileImage className="h-3.5 w-3.5" />}
                견적 요청 기록
              </button>
              <button className="maju-button-primary h-8 justify-center text-xs disabled:opacity-50" disabled={!quoteDraftSavedAt || Boolean(savingAction)} onClick={() => void recordQuoteSent()} type="button">
                {savingAction === "견적 발송" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MessageCircle className="h-3.5 w-3.5" />}
                견적 발송 기록
              </button>
              <button
                className="maju-button-secondary col-span-2 h-8 justify-center text-xs disabled:opacity-50"
                disabled={!nextActionDate || Boolean(savingAction)}
                onClick={() => void recordQuoteFollowUp()}
                type="button"
              >
                {savingAction === "재연락 예정" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarDays className="h-3.5 w-3.5" />}
                {nextActionDate ? "재연락 예정 기록" : "재연락일 선택 필요"}
              </button>
            </div>
          </div> : null}

          <section className="rounded-lg border border-slate-200 bg-white p-3 text-xs font-bold text-slate-600" aria-labelledby="lead-business-identity-title">
            <h4 className="mb-1 text-sm font-black text-slate-950" id="lead-business-identity-title">기본 정보</h4>
            <PermitDetailRow label="주소" value={lead.address || "확인 필요"} />
            <PermitDetailRow label="전화" value={lead.phone || "확인 필요"} />
            <PermitDetailRow label="대표자" value={lead.representativeName || "확인 필요"} />
            <PermitDetailRow label="인허가일" value={getPermitLeadOpenDate(lead) || "확인 필요"} />
            <PermitDetailRow label={lead.source === "kakao_keyword_search" ? "탐색 기준점" : "관할기관"} value={lead.jurisdiction || "확인 필요"} />
            <PermitDetailRow label="리드 출처" value={permitLeadSourceLabel(lead.source)} />
            <div className="mt-2 grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
              <span className="text-slate-500">사업자번호</span>
              <input
                aria-describedby={businessNumberMessage ? "lead-business-number-message" : undefined}
                aria-label="사업자등록번호"
                className="h-9 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 text-sm font-bold tracking-wide text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                inputMode="numeric"
                maxLength={12}
                onChange={(event) => setBusinessNumberDraft(event.target.value)}
                placeholder="숫자 10자리"
                value={businessNumberDraft}
              />
              <button
                className="maju-button-primary h-9 justify-center px-3 text-xs"
                disabled={businessNumberSaving || businessNumberDraft.replace(/[^0-9]/g, "") === (lead.businessNumber || "").replace(/[^0-9]/g, "")}
                onClick={() => void saveBusinessNumber()}
                type="button"
              >
                {businessNumberSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                저장
              </button>
            </div>
            {businessNumberMessage ? (
              <p className={`mt-2 text-xs font-bold ${businessNumberMessage.includes("저장했습니다") || businessNumberMessage.includes("비웠습니다") ? "text-teal-700" : "text-rose-700"}`} id="lead-business-number-message" role="status">
                {businessNumberMessage}
              </p>
            ) : null}
            {lead.isDuplicate || lead.excludeReason ? <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1.5 text-xs font-bold text-amber-800">제외 사유: {lead.excludeReason}</p> : null}
          </section>

          <div className="scroll-mt-20 rounded-lg border border-slate-200 bg-white p-3" ref={historySectionRef}>
            <button aria-expanded={historyOpen} className="flex w-full items-start justify-between gap-3 text-left" onClick={() => setHistoryOpen((value) => !value)} type="button">
              <div>
                <p className="text-sm font-black text-slate-950">최근 영업 이력</p>
                <p className="mt-0.5 text-xs font-semibold text-slate-500">
                  {actionHistory.length ? `${actionHistory.length.toLocaleString()}건 기록됨` : "아직 기록 없음"}
                </p>
              </div>
              <span className="flex shrink-0 items-center gap-2 text-slate-400">
                <MessageSquareText className="h-4 w-4" />
                <ChevronDown className={`h-4 w-4 transition ${historyOpen ? "rotate-180" : ""}`} />
              </span>
            </button>
            {historyOpen ? (
              <div className="mt-3 space-y-2">
                {historyState === "loading" ? (
                  <p className="flex items-center gap-1.5 rounded-lg bg-slate-50 px-3 py-2 text-xs font-bold text-slate-500">
                    <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                    이력을 불러오는 중입니다.
                  </p>
                ) : actionHistory.length ? (
                  actionHistory.slice(0, historyVisibleCount).map((action) => (
                    <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2" key={action.id}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-black text-slate-950">{action.result || permitLeadActionLabel(action.actionType)}</span>
                        <span className="shrink-0 text-xs font-bold text-slate-400">{action.createdAt}</span>
                      </div>
                      <p className="mt-1 flex items-center gap-1 text-xs font-bold text-slate-600">
                        <UserCheck className="h-3 w-3 text-teal-600" />
                        컨택 담당 · {action.actorName || "담당자 미기록"}
                      </p>
                      {action.memo ? <p className="mt-1 whitespace-pre-wrap text-xs font-semibold leading-5 text-slate-700">{action.memo}</p> : null}
                    </div>
                  ))
                ) : (
                  <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs font-bold text-slate-500">
                    {historyState === "error" ? "이력을 불러오지 못했습니다." : "아직 기록된 영업 이력이 없습니다."}
                  </p>
                )}
                {historyState === "ready" && actionHistory.length > 5 ? (
                  <button
                    className="maju-button-secondary h-8 w-full justify-center text-xs"
                    onClick={() => setHistoryVisibleCount((count) => (count >= actionHistory.length ? 5 : actionHistory.length))}
                    type="button"
                  >
                    {historyVisibleCount >= actionHistory.length ? "최근 5건만 보기" : `전체 ${actionHistory.length.toLocaleString()}건 보기`}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          <details className="rounded-lg border border-slate-200 bg-white p-3">
            <summary className="cursor-pointer text-sm font-black text-slate-800">수정 기록</summary>
            <div className="mt-2"><LeadChangeHistory leadId={lead.id} /></div>
          </details>

          {isLeadBusinessHoursDraftEnabled() ? <div className="rounded-lg border border-amber-200 bg-amber-50 p-3"><p className="text-sm font-black text-amber-950">영업시간·브레이크타임</p><p className="mt-1 text-xs font-semibold text-amber-800">현재 · {formatLeadBusinessHours(lead.businessHourIntervals || [])}</p><p className="mt-1 text-xs font-semibold text-amber-800">빠른 입력 예: 매일 15:00~17:00 브레이크 · 월 휴무</p><input className="mt-2 h-9 w-full rounded-lg border border-amber-200 bg-white px-3 text-xs font-bold" onChange={(event) => setBusinessHoursDraft(event.target.value)} value={businessHoursDraft} /><button className="maju-button-secondary mt-2 h-8 text-xs" disabled={businessHoursSaving || !businessHoursDraft.trim()} onClick={() => void saveBusinessHours()} type="button">{businessHoursSaving ? "저장 중" : "저장"}</button>{businessHoursMessage ? <p className="mt-2 text-xs font-bold text-amber-900">{businessHoursMessage}</p> : null}</div> : null}
          <div className="scroll-mt-20 rounded-lg border border-slate-200 bg-white p-3" ref={resultSectionRef}>
            <button aria-expanded={resultOpen} className="flex w-full items-start justify-between gap-3 text-left" onClick={() => setResultOpen((value) => !value)} type="button">
              <div>
                <p className="text-sm font-black text-slate-950">영업 결과 기록</p>
                <p className="mt-0.5 text-xs font-semibold leading-4 text-slate-500">{resultOpen ? "통화, DM, 방문 결과를 저장합니다." : "메모와 다음 액션일을 기록할 때 펼치세요."}</p>
              </div>
              <span className="flex shrink-0 items-center gap-2 text-slate-400">
                <CalendarDays className="h-4 w-4" />
                <ChevronDown className={`h-4 w-4 transition ${resultOpen ? "rotate-180" : ""}`} />
              </span>
            </button>
            {resultOpen ? (
              <div className="mt-3 grid grid-cols-2 gap-2">
              <label className="col-span-2 text-xs font-black text-slate-500">
                다음 액션일
                <input
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 outline-none focus:border-teal-500"
                  onChange={(event) => setNextActionDate(event.target.value)}
                  type="date"
                  value={nextActionDate}
                />
              </label>
              <textarea
                className="col-span-2 min-h-20 resize-none rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold leading-5 text-slate-700 outline-none focus:border-teal-500"
                onChange={(event) => setActionMemo(event.target.value)}
                placeholder="통화 내용, DM 답변, 방문 시 확인할 내용 등을 남겨주세요."
                value={actionMemo}
              />
              {STANDARD_VISIT_RESULTS.map((result) => (
                <PermitActionButton
                  disabled={Boolean(savingAction)}
                  icon={result === "거절" ? CircleSlash : result === "거래 시작" ? UserCheck : MapPin}
                  key={result}
                  label={result}
                  loading={savingAction === result}
                  onClick={() => void recordAction(VISIT_RESULT_ACTION_TYPE[result] as PermitLeadActionKind, result)}
                />
              ))}
              </div>
            ) : null}
          </div>
          <div className="flex justify-end">
            <button className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-bold text-rose-600 hover:bg-rose-50" disabled={Boolean(savingAction)} onClick={() => void recordAction("exclude", "제외")} title="중복·비대상 리드를 목록에서 뺍니다." type="button">
              {savingAction === "제외" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CircleSlash className="h-3.5 w-3.5" />}
              영업 제외
            </button>
          </div>
        </div>
        {detailMode === "page" && detailTab !== "overview" ? (
          <section aria-labelledby={`lead-tab-${detailTab}`} className="space-y-3 p-4 pb-24" id={`lead-detail-${detailTab}`} role="tabpanel">
            {detailTab === "delivery" ? (
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h4 className="font-black text-slate-950">배송 기록</h4>
                    <p className="mt-1 text-sm text-slate-600">연결된 거래처의 배송 관련 메모·특이사항을 최신순 최대 50건 표시합니다. 실제 배송 상태·사진 증빙 이력과는 구분됩니다.</p>
                    {!isStoreDeliveryProofHistoryEnabled() ? <span className="mt-2 inline-flex rounded-full bg-amber-100 px-2 py-1 text-xs font-bold text-amber-800">실제 배송 증빙 기능 꺼짐 · SQL 승인 대기</span> : null}
                  </div>
                  {linkedCustomerId ? (
                    <button className="maju-button-secondary h-9 px-3 text-xs" disabled={deliveryHistoryState === "loading"} onClick={() => void loadDeliveryHistory()} type="button">
                      <RefreshCw className={`h-3.5 w-3.5 ${deliveryHistoryState === "loading" ? "animate-spin" : ""}`} />
                      새로고침
                    </button>
                  ) : null}
                </div>
                {!linkedCustomerId ? (
                  <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">리드에는 배송 기록이 없습니다. 거래처로 연결하면 이 탭에서 배송 이력을 확인할 수 있습니다.</p>
                ) : null}
                {linkedCustomerId && deliveryHistoryState === "loading" ? (
                  <p className="mt-3 flex items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm font-bold text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />배송 기록을 불러오는 중입니다.</p>
                ) : null}
                {linkedCustomerId && deliveryHistoryState === "error" ? (
                  <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm font-bold text-rose-700" role="alert">배송 기록을 불러오지 못했습니다. 담당 거래처 권한과 연결 상태를 확인한 뒤 다시 시도해주세요.</p>
                ) : null}
                {linkedCustomerId && deliveryHistoryState === "ready" && !deliveryHistory.length ? (
                  <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">아직 저장된 배송 기록이 없습니다.</p>
                ) : null}
                {deliveryHistory.length ? (
                  <div className="mt-3 space-y-2">
                    {deliveryHistory.map((note) => (
                      <article className="rounded-lg border border-teal-100 bg-teal-50/50 p-3" key={note.id}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="flex items-center gap-1.5 text-sm font-black text-teal-950"><Truck className="h-4 w-4 text-teal-700" />배송 메모</p>
                          <time className="text-xs font-bold text-slate-500">{note.createdAt}</time>
                        </div>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{note.memo}</p>
                        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold text-slate-500">
                          <span>기록자 · {note.createdByName || "담당자 미기록"}</span>
                          {note.nextAction ? <span>다음 조치 · {note.nextAction}</span> : null}
                        </div>
                      </article>
                    ))}
                    {deliveryHistoryTruncated ? <p className="text-xs font-bold text-amber-700">최근 50건을 표시합니다. 전체 기록은 거래처 원장에서 확인하세요.</p> : null}
                  </div>
                ) : null}
                {linkedCustomerId ? <a className="maju-button-secondary mt-3 inline-flex h-11" href={withPermitLeadCompanyQuery(`/crm/timeline?section=ledger&customerId=${encodeURIComponent(linkedCustomerId)}`)}>연결된 거래처 보기</a> : null}
              </div>
            ) : null}
            {detailTab === "sales" ? (
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <h4 className="font-black text-slate-950">영업 기록</h4>
                {historyState === "loading" ? <p className="mt-2 text-sm text-slate-500">기록을 불러오는 중입니다.</p> : null}
                {historyState === "error" ? <p className="mt-2 text-sm text-rose-700">기록을 불러오지 못했습니다.</p> : null}
                {historyState === "ready" && !actionHistory.length ? <p className="mt-2 text-sm text-slate-500">아직 기록이 없습니다.</p> : null}
                <div className="mt-3 space-y-2">
                  {actionHistory.map((action) => (
                    <article className="rounded-lg bg-slate-50 p-3 text-sm" key={action.id}>
                      <p className="font-bold text-slate-900">{action.result || permitLeadActionLabel(action.actionType)}{action.memo?.startsWith("단가표 전달 · 기사") ? <span className="ml-2 rounded-md bg-teal-100 px-1.5 py-0.5 text-xs font-black text-teal-800">기사 전달</span> : null}</p>
                      <p className="mt-1 text-xs text-slate-500">{action.createdAt} · {action.actorName || "담당자 미기록"}</p>
                      {action.memo ? <p className="mt-2 whitespace-pre-wrap text-slate-700">{action.memo}</p> : null}
                    </article>
                  ))}
                </div>
                <button className="maju-button-secondary mt-3 h-11" onClick={() => setDetailTab("overview")} type="button">새 영업 결과 기록</button>
              </div>
            ) : null}
            {detailTab === "files" ? (
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <h4 className="font-black text-slate-950">파일·사진</h4>
                {(convertedCustomerId || lead.matchedCustomerId)
                  ? <CustomerAttachmentUploadPanel customerId={convertedCustomerId || lead.matchedCustomerId || ""} customerName={lead.businessName} />
                  : <div className="mt-2"><p className="text-sm text-slate-600">리드 파일 저장소는 준비 중입니다. 거래처로 연결되면 사업자등록증과 배송 사진을 이곳에서 관리할 수 있습니다.</p>{!isLeadNativeAttachmentsEnabled() ? <span className="mt-2 inline-flex rounded-full bg-amber-100 px-2 py-1 text-xs font-bold text-amber-800">전환 전 리드 파일 기능 꺼짐 · SQL 승인 대기</span> : null}</div>}
              </div>
            ) : null}
            {detailTab === "changes" ? (
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <h4 className="font-black text-slate-950">수정 기록</h4>
                <div className="mt-2"><LeadChangeHistory leadId={lead.id} /></div>
              </div>
            ) : null}
          </section>
        ) : null}
        <div className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-2 gap-2 border-t border-slate-200 bg-white/95 p-3 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur sm:hidden">
          <button className="maju-button-primary h-11 justify-center" onClick={() => focusMobileSection("result")} type="button">
            <MessageCircle className="h-4 w-4" />
            컨택 기록
          </button>
          <button className="maju-button-secondary h-11 justify-center" onClick={() => focusMobileSection("history")} type="button">
            <MessageSquareText className="h-4 w-4" />
            이력 {actionHistory.length ? `${actionHistory.length}건` : "보기"}
          </button>
        </div>
      </div>
    </div>
  );
}

// 리드가 어디서 왔는지(공공 인허가 신규 개업 vs 카카오 키워드 탐색으로 찾은 기존 운영 매장)를
// 사람이 읽을 수 있는 라벨로 바꿉니다. 2026-08-31 피드백으로 추가된 영업리드 확장 탐색 소스는
// 개업일자 신뢰도가 낮아(개업일 자체가 없음) 담당자가 헷갈리지 않도록 명시적으로 구분합니다.
function permitLeadSourceLabel(source?: string): string {
  switch (source) {
    case "kakao_keyword_search":
      return "영업리드 탐색(카카오, 운영중 매장)";
    case "gov_restaurant_api":
      return "전국 공공데이터(자동)";
    case "seoul_opendata_api":
      return "서울시 공공데이터(자동)";
    case "localdata_api":
      return "지방행정 인허가(자동)";
    case "manual_upload":
      return "수동 업로드";
    default:
      return "확인 필요";
  }
}

function PermitDetailRow({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <p className="flex items-center justify-between gap-2 border-b border-slate-100 py-1 last:border-0">
      <span className="shrink-0 text-slate-400">{label}</span>
      <span className="truncate text-right text-slate-800">{value}</span>
    </p>
  );
}

function PermitActionButton({
  disabled,
  icon: Icon,
  label,
  loading,
  onClick
}: {
  readonly disabled?: boolean;
  readonly icon: LucideIcon;
  readonly label: string;
  readonly loading?: boolean;
  readonly onClick: () => void;
}) {
  return (
    <button className="maju-button-secondary justify-center disabled:cursor-not-allowed disabled:opacity-50" disabled={disabled} onClick={onClick} type="button">
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon className="h-4 w-4" />}
      {label}
    </button>
  );
}

function PermitLeadActionRailButton({
  disabled,
  icon: Icon,
  label,
  loading,
  onClick,
  primary
}: {
  readonly disabled?: boolean;
  readonly icon: LucideIcon;
  readonly label: string;
  readonly loading?: boolean;
  readonly onClick: () => void;
  readonly primary?: boolean;
}) {
  return (
    <button
      className={`flex h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
        primary ? "border-teal-700 bg-teal-700 text-white shadow-sm shadow-teal-900/15" : "border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-200 hover:bg-teal-50 hover:text-teal-800"
      }`}
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon className="h-4 w-4" />}
      <span className="truncate">{label}</span>
    </button>
  );
}

function PermitLeadQueueCard({
  description,
  icon: Icon,
  leads,
  onFocus,
  title,
  tone
}: {
  readonly description: string;
  readonly icon: LucideIcon;
  readonly leads: PermitLeadItem[];
  readonly onFocus: () => void;
  readonly title: string;
  readonly tone: "amber" | "blue" | "pink" | "teal";
}) {
  const toneClassName =
    tone === "teal"
      ? "border-teal-100 bg-teal-50/70 text-teal-800"
      : tone === "pink"
        ? "border-slate-200 bg-slate-100/70 text-slate-800"
        : tone === "amber"
          ? "border-amber-100 bg-amber-50/70 text-amber-800"
          : "border-teal-100 bg-teal-50/70 text-teal-800";

  return (
    <button
      className="group flex min-h-[104px] flex-col rounded-lg border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-teal-200 hover:shadow-md"
      onClick={onFocus}
      type="button"
    >
      <span className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2">
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg border ${toneClassName}`}>
          <Icon className="h-4 w-4" />
        </span>
        <span className="truncate text-sm font-black text-slate-950">{title}</span>
        </span>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-black text-slate-600">{leads.length.toLocaleString()}곳</span>
      </span>
      <span className="mt-1 truncate text-xs font-semibold text-slate-500">{description}</span>
      <span className="mt-2 space-y-1">
        {leads.slice(0, 1).map((lead) => {
          const confidence = getLeadConfidence(lead);
          return (
            <span className="flex min-w-0 items-center justify-between gap-2 rounded-md bg-slate-50 px-2 py-1.5" key={lead.id}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-black text-slate-800">{lead.businessName}</span>
                <span className="mt-0.5 block text-xs font-semibold leading-4 text-slate-500">
                  {confidence.reasons.length ? `우선순위 근거 · ${confidence.reasons.slice(0, 2).join(" · ")}` : "우선순위 근거 확인 필요"}
                </span>
              </span>
              <span className="shrink-0 text-xs font-black text-teal-700" title={`리드 신뢰도 ${confidence.score}점 · ${confidence.label}`}>{confidence.score}</span>
            </span>
          );
        })}
        {!leads.length ? <span className="block rounded-md bg-slate-50 px-2 py-2 text-xs font-bold text-slate-400">현재 대기 없음</span> : null}
      </span>
    </button>
  );
}

function LeadSourceStatusCard({
  description,
  status,
  title,
  tone
}: {
  readonly description: string;
  readonly status: string;
  readonly title: string;
  readonly tone: "idle" | "ready" | "warning";
}) {
  const toneClassName =
    tone === "ready"
      ? "border-teal-100 bg-teal-50/60 text-teal-800"
      : tone === "warning"
        ? "border-amber-200 bg-amber-50/70 text-amber-800"
        : "border-slate-200 bg-white text-slate-600";
  const dotClassName = tone === "ready" ? "bg-teal-500" : tone === "warning" ? "bg-amber-500" : "bg-slate-300";

  return (
    <div className={`rounded-lg border px-3 py-2.5 ${toneClassName}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-xs font-black text-slate-950">{title}</p>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/80 px-2 py-0.5 text-xs font-black">
          <span className={`h-1.5 w-1.5 rounded-full ${dotClassName}`} />
          {status}
        </span>
      </div>
      <p className="mt-1 truncate text-xs font-bold">{description}</p>
    </div>
  );
}

function LeadQuickFilterChip({
  active,
  count,
  label,
  onClick
}: {
  readonly active: boolean;
  readonly count?: number;
  readonly label: string;
  readonly onClick: () => void;
}) {
  return (
    // 12/15 D-M3: 직접 만든 24px 알약 → 공용 Chip(휴대폰 44px·같은 켜짐 모양).
    <Chip className="shrink-0" onClick={onClick} selected={active}>
      {label}{typeof count === "number" ? <span className="ml-1 opacity-70">{count.toLocaleString()}</span> : null}
    </Chip>
  );
}

/** 11/4: 주소에서 시·군·구 라벨("서울 강남구")을 뽑습니다. 리드 목록의 영업 지역 필터용. */
function getLeadSigunguLabel(address?: string | null) {
  const tokens = (address || "").trim().split(/\s+/);
  if (tokens.length < 2) return "";
  const province = tokens[0].replace(/(특별자치시|특별자치도|특별시|광역시|도)$/, "");
  return `${province} ${tokens[1]}`;
}

