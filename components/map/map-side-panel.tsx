"use client";

import { mapLeadBadgeState, StoreSignupBadge, type useStoreSignupStatus } from "@/components/store-signup-badge";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  Clock,
  Download,
  Loader2,
  Navigation,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  Store,
  ArrowLeft,
} from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state";
import { MapLeadChannelIcons, resolvePlaceUrls } from "@/components/map-lead-channel-icons";
import { MapListRow, StageChipSelect } from "@/components/map/map-list-row";
import { LeadFavoriteButton } from "@/components/lead-favorite-button";
import type { useLeadFavorites } from "@/components/use-lead-favorites";
import { LIST_CHUNK, visibleCount } from "@/domains/route/list-chunk";
import {
  getPermitLeadOpenDate,
} from "@/domains/lead/map-filters";
import { getMapLeadReminderLabel, runMapLeadStageBulk } from "@/lib/map-lead-workflow";
import type {
  PermitLeadItem,
} from "@/lib/store";
import { isSelectableLeadStatus, LEAD_STAGE_OPTIONS, toLeadStageValue } from "@/domains/lead/lead-status";
import { formatStoreArea, type StoreAreaUnit } from "@/domains/lead/store-area";
import {
  formatDistanceKmLabel,
  formatMinutes,
  gradeBadgeClass,
} from "@/lib/route-map-utils";
import { businessStatusClass, displayIndustry, getBusinessStatusLabel, getLeadConfidence, permitGradeToneClassName, type StoreRow } from "@/components/map/map-row-helpers";
import { deliveryResultParts } from "@/domains/lead/delivery-result";
import { useLeadDeliveryResults } from "@/components/map/use-lead-delivery-results";
import { LEAD_LIST_SORT_OPTIONS, sortLeadList, type LeadListSortKey } from "@/components/map/lead-list-sort";
import { runLeadBulkBatches, type LeadBulkJob } from "@/domains/lead/bulk-enrichment";

type LeadEnrichmentProgress = {
  completedBefore: number;
  failedBefore: number;
  batchIds: string[];
  failed: number;
  jobId: string | null;
  processed: number;
  remainingIds: string[];
  status: "running" | "completed" | "cancelled";
  succeeded: number;
  total: number;
};

async function leadBulkResponse(response: Response): Promise<LeadBulkJob> {
  const payload = await response.json().catch(() => null) as (LeadBulkJob & { message?: string }) | null;
  if (!response.ok || !payload) throw new Error(payload?.message || "외부 정보 작업을 처리하지 못했습니다.");
  return payload;
}

async function postLeadBulk(body: Record<string, unknown>) {
  return leadBulkResponse(await fetch("/api/leads/bulk-enrichment", {
    body: JSON.stringify(body), headers: { "Content-Type": "application/json" }, method: "POST"
  }));
}

async function getLeadBulk(jobId: string) {
  return leadBulkResponse(await fetch(`/api/leads/bulk-enrichment?jobId=${encodeURIComponent(jobId)}`, { cache: "no-store" }));
}

export function StoreManagementPanel({
  linkedLeads,
  onOpenLinkedLead,
  collapsed,
  notice,
  dataRegistrationHref,
  distanceRecalcError,
  onEditStore,
  onRecalculateDistances,
  onSelectStore,
  onClearFilter,
  onToggleCollapsed,
  recalculatingDistances,
  selectedStoreId,
  sourceReady,
  stores,
  tabs,
  listHeader,
  title
}: {
  readonly collapsed: boolean;
  /** 목록 맨 위 한 줄 안내(거래처 수·위치 못 찾음·추정). 없으면 안 그림. */
  readonly notice?: ReactNode;
  readonly dataRegistrationHref: string;
  readonly distanceRecalcError: string;
  readonly onEditStore: (storeId: string) => void;
  readonly onRecalculateDistances: (missingStores: StoreRow[]) => Promise<{ ok: boolean; message?: string }>;
  readonly onSelectStore: (storeId: string) => void;
  readonly linkedLeads?: ReadonlyMap<string | undefined, readonly { id: string; businessName: string }[]>;
  readonly onOpenLinkedLead?: (id: string) => void;
  readonly onClearFilter?: () => void;
  readonly onToggleCollapsed: () => void;
  readonly recalculatingDistances: boolean;
  readonly selectedStoreId: string;
  readonly sourceReady: boolean;
  readonly stores: StoreRow[];
  /** 시안 ⑫: 신규·영업·거래처 탭. 있으면 제목 줄 대신 얇은 요약 줄 + 탭 순서로 보여줍니다. */
  readonly tabs?: ReactNode;
  readonly listHeader?: ReactNode;
  readonly title: string;
}) {
  const storesMissingDistance = stores.filter((store) => !store.distanceKm && store.address);
  // 2026-08-31 피드백("지도 마커를 클릭하면 우측 패널도 동일한 상호명이 나오도록") 대응: 마커를
  // 클릭하면 selectedStoreId는 바뀌어 강조 스타일(bg-teal-50)은 적용되지만, 그 항목이 이미 스크롤
  // 밖에 있으면 화면에는 안 보여서 "우측 패널이 안 맞다"고 느껴집니다. 선택된 항목의 DOM을 ref로
  // 잡아두고 selectedStoreId가 바뀔 때마다 목록 스크롤을 그 항목으로 자동 이동시킵니다.
  const itemRefs = useRef<Record<string, HTMLDivElement | null>>({});
  // 목록 나눠 그리기: LIST_CHUNK줄씩, 선택한 줄까지는 항상 그린다.
  const [storeLimit, setStoreLimit] = useState(LIST_CHUNK);
  const storeShownIndex = stores.findIndex((store) => store.id === selectedStoreId);
  const storeShown = visibleCount(storeLimit, stores.length, storeShownIndex);
  useEffect(() => {
    if (!selectedStoreId) return;
    itemRefs.current[selectedStoreId]?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [selectedStoreId, storeShownIndex]);
  if (collapsed) {
    return (
      <aside className="flex min-h-0 items-center justify-center gap-1.5 border-r border-slate-200/80 bg-white px-1.5 py-2">
        <button
          aria-label="거래처 목록 패널 펼치기"
          className="maju-button-secondary h-8 w-8 shrink-0 px-0"
          onClick={onToggleCollapsed}
          type="button"
        >
          <PanelLeftOpen className="h-3.5 w-3.5" />
        </button>
        <span className="relative inline-flex shrink-0" title={title}>
          <Store className="h-4 w-4 text-slate-500" />
          <span className="absolute -right-2 -top-2 grid h-4 min-w-[16px] place-items-center rounded-full bg-teal-700 px-1 text-xs font-black leading-none text-white">
            {stores.length}
          </span>
        </span>
      </aside>
    );
  }

  return (
    <aside className="h-full min-h-0 overflow-y-auto border-r border-slate-200/80 bg-white lg:overflow-visible">
      <div className="flex h-full min-h-0 flex-col">
        {tabs ? (
          <>
            {tabs}
            <div className="flex shrink-0 items-center gap-2 whitespace-nowrap border-b border-slate-100 bg-slate-50 px-3 py-2 text-[13px]">
              <span className="min-w-0 truncate font-bold text-slate-900">{title}</span>
              <span className="shrink-0 text-xs text-slate-400">{stores.length.toLocaleString()}곳</span>
              {onClearFilter ? (
                <button className="ml-auto h-7 shrink-0 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700 hover:bg-slate-50" onClick={onClearFilter} title="담당자 선택을 풀고 전체 거래처 보기" type="button">
                  담당자 해제
                </button>
              ) : null}
            </div>
          </>
        ) : (
          <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50 px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-black text-slate-950">{title}</p>
              <p className="mt-0.5 truncate text-xs font-medium text-slate-500">목록 {stores.length.toLocaleString()}곳</p>
            </div>
            {onClearFilter ? (
              <button className="maju-button-secondary ml-auto h-8 shrink-0 px-2 text-xs" onClick={onClearFilter} title="담당자 선택을 풀고 전체 거래처 보기" type="button">
                <ArrowLeft className="h-3.5 w-3.5" />
                담당자 해제
              </button>
            ) : null}
            <button
              aria-label="거래처 목록 패널 접기"
              className="maju-button-secondary h-8 w-8 shrink-0 px-0"
              onClick={onToggleCollapsed}
              type="button"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          </div>
        )}
        {listHeader}
        {storesMissingDistance.length > 0 ? (
          <div className="shrink-0 border-b border-slate-200/80 bg-amber-50 px-3 py-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold leading-4 text-amber-800">거리 미계산 {storesMissingDistance.length}곳</p>
              <button
                className="maju-button-secondary h-7 shrink-0 px-2 text-xs disabled:cursor-not-allowed disabled:opacity-60"
                disabled={recalculatingDistances}
                onClick={() => void onRecalculateDistances(storesMissingDistance)}
                type="button"
              >
                {recalculatingDistances ? <Loader2 className="h-3 w-3 animate-spin" /> : <Navigation className="h-3 w-3" />}
                거리 계산
              </button>
            </div>
            {distanceRecalcError ? <p className="mt-1 text-xs font-bold leading-4 text-rose-600">{distanceRecalcError}</p> : null}
          </div>
        ) : null}
        <div className="max-h-[calc(100vh-260px)] min-h-0 flex-1 overflow-auto xl:max-h-none">
          {notice}
          {stores.length ? (
            <>
              {stores.slice(0, storeShown).map((store, storeIndex) => (
                <MapListRow
                  badges={
                    <>
                      <span className={gradeBadgeClass(store.grade)}>{store.grade}</span>
                      {onOpenLinkedLead && linkedLeads?.get(store.id)?.map((lead, index) => (
                        <Button key={lead.id} className="relative z-10 shrink-0" type="button" variant="link" size="inline" onClick={event => {
                          event.stopPropagation();
                          onOpenLinkedLead(lead.id);
                        }}>리드 상세 {index + 1}</Button>
                      ))}
                      <span className={businessStatusClass(store.businessStatus)}>{getBusinessStatusLabel(store.businessStatus)}</span>
                    </>
                  }
                  editLabel={`${store.name} 상세 편집`}
                  index={storeIndex}
                  itemRef={(el) => {
                    itemRefs.current[store.id] = el;
                  }}
                  key={store.id}
                  name={store.name}
                  nameTitle={store.address || store.region}
                  onEdit={() => onEditStore(store.id)}
                  onSelect={() => onSelectStore(store.id)}
                  selected={store.id === selectedStoreId}
                  subText={<>{store.address || store.region}<span className="text-slate-400"> · {formatDistanceKmLabel(store.distanceKm)} · {formatMinutes(store.durationMinutes || 0)} · {store.expectedRevenue.toLocaleString()}만원</span></>}
                  total={stores.length}
                />
              ))}
              {storeShown < stores.length ? (
                <button className="maju-button-secondary m-2 h-9 w-[calc(100%-1rem)] justify-center text-xs" onClick={() => setStoreLimit(storeShown + LIST_CHUNK)} type="button">더 보기 ({(stores.length - storeShown).toLocaleString()}곳 남음)</button>
              ) : null}
            </>
          ) : (
            <div className="grid h-full min-h-[180px] place-items-center px-4">
              <EmptyState
                action={!sourceReady ? <Link className="maju-button-primary h-8" href={dataRegistrationHref}>거래처 등록하기</Link> : undefined}
                bare
                description={sourceReady ? "등급 필터나 검색어를 조정해 주세요." : "거래처를 먼저 등록하면 담당자별 거래처 목록이 표시됩니다."}
                message={sourceReady ? "조건에 맞는 거래처가 없습니다." : "등록된 운영 거래처가 없습니다."}
              />
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

/** 2026-08-30 피드백("우측 패널 전체거래처는 거래처,리드목록 구별을 해야함") 대응: StoreManagementPanel과
 * 같은 레이아웃으로 신규 리드 목록을 보여줍니다. 클릭하면 previewLeadId가 바뀌어 지도 카드가 열리고
 * (신규 리드 클릭 시 지도 포커스 버그 수정과 같은 focusedMarkerId 경로를 그대로 씁니다), 우선순위·안정도는
 * 이미 카드에도 쓰는 getLeadConfidence 점수를 그대로 재사용합니다(새 산정 로직 없음). */
export function LeadListPanel({
  signupStatus,
  areaUnit,
  favorites,
  collapsed,
  leads,
  loadState,
  onSelectLead,
  onOpenDetail,
  onRetry,
  onOpenTable,
  onToggleCollapsed,
  onUpdateStage,
  selectedLeadId,
  selectionScope,
  tabs,
  listHeader,
  title
}: {
  readonly areaUnit: StoreAreaUnit;
  readonly collapsed: boolean;
  /** 12/25: 회사 공용 ★(주요 세일즈 팔로업). 상호명 왼쪽에 둔다. */
  readonly favorites?: ReturnType<typeof useLeadFavorites>;
  readonly signupStatus?: ReturnType<typeof useStoreSignupStatus>;
  readonly leads: Array<PermitLeadItem & { distanceKm?: number }>;
  readonly loadState: "idle" | "loading" | "ready" | "error";
  readonly onSelectLead: (leadId: string) => void;
  readonly onOpenDetail: (leadId: string) => void;
  readonly onRetry: () => void;
  readonly onOpenTable: () => void;
  readonly onToggleCollapsed: () => void;
  readonly onUpdateStage: (leadId: string, status: string, memo?: string) => Promise<{ ok: boolean; message?: string }>;
  readonly selectedLeadId: string;
  readonly selectionScope?: string;
  /** 시안 ⑫: 일괄 변경 줄 아래에 놓을 "신규 · 영업 · 거래처" 탭. 있으면 제목 줄을 생략합니다. */
  readonly tabs?: ReactNode;
  readonly listHeader?: ReactNode;
  readonly title: string;
}) {
  const deliveryResults = useLeadDeliveryResults();
  const [selectedLeadIds, setSelectedLeadIds] = useState<Set<string>>(new Set());
  const [bulkStage, setBulkStage] = useState("");
  const [bulkReason, setBulkReason] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMessage, setBulkMessage] = useState("");
  const [enrichmentError, setEnrichmentError] = useState("");
  const [enrichmentProgress, setEnrichmentProgress] = useState<LeadEnrichmentProgress | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const enrichmentPollRef = useRef(0);
  // 대표 요청(10-29): 상호명·업종·개업일·등급 오름차순/내림차순 정렬. "기본"은 지도 필터 결과 순서.
  const [sortKey, setSortKey] = useState<LeadListSortKey>("default");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const sortedLeads = useMemo(() => sortLeadList(leads, sortKey, sortDirection), [leads, sortKey, sortDirection]);
  const [leadLimit, setLeadLimit] = useState(LIST_CHUNK);
  const leadShownIndex = sortedLeads.findIndex((lead) => lead.id === selectedLeadId);
  const leadShown = visibleCount(leadLimit, sortedLeads.length, leadShownIndex);
  // 2026-08-31 피드백 대응: StoreManagementPanel과 동일하게, 마커 클릭으로 selectedLeadId가
  // 바뀌면 그 리드 항목이 스크롤 밖에 있어도 자동으로 보이도록 스크롤합니다.
  const itemRefs = useRef<Record<string, HTMLDivElement | null>>({});
  useEffect(() => {
    if (!selectedLeadId) return;
    itemRefs.current[selectedLeadId]?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [selectedLeadId, leadShownIndex]);
  useEffect(() => {
    // 지도 이동·캐시 교체 때는 체크를 보존하되 업무 필터가 바뀌면 이전 대상을 해제한다.
    setSelectedLeadIds(current => current.size ? new Set() : current);
  }, [selectionScope]);
  useEffect(() => () => { enrichmentPollRef.current += 1; }, []);

  const visibleSelected = leads.reduce((sum, lead) => sum + Number(selectedLeadIds.has(lead.id)), 0);
  const allSelected = leads.length > 0 && visibleSelected === leads.length;
  const outsideSelected = selectedLeadIds.size - visibleSelected;
  const toggleVisibleSelection = () => {
    const next = new Set(selectedLeadIds);
    for (const lead of leads) {
      if (allSelected) next.delete(lead.id);
      else next.add(lead.id);
    }
    setSelectedLeadIds(next);
  };
  const toggleLeadSelection = (leadId: string) => {
    setSelectedLeadIds((current) => {
      const next = new Set(current);
      if (next.has(leadId)) next.delete(leadId);
      else next.add(leadId);
      return next;
    });
  };
  const applyBulkStage = async () => {
    if (!bulkStage || !selectedLeadIds.size) return;
    setBulkBusy(true);
    setBulkMessage("");
    const results = await runMapLeadStageBulk(
      Array.from(selectedLeadIds),
      (leadId) => onUpdateStage(leadId, bulkStage, bulkReason || undefined),
      4
    );
    const failed = results.filter((result) => !result.ok);
    const succeeded = results.length - failed.length;
    setBulkMessage(failed.length ? `${succeeded}곳 변경 · ${failed.length}곳 실패` : `${succeeded}곳 단계를 변경했습니다.`);
    setSelectedLeadIds(new Set(failed.map((result) => result.leadId)));
    setRowErrors(Object.fromEntries(failed.map((result) => [result.leadId, result.message || "단계 변경에 실패했습니다."])));
    setBulkBusy(false);
  };
  const applyLeadJob = (job: LeadBulkJob, batchIds: string[], remainingIds: string[], completedBefore = 0, failedBefore = 0, total = job.totalItems + remainingIds.length) => {
    const terminal = job.status === "completed" || job.status === "cancelled" || job.status === "failed";
    setEnrichmentProgress({
      batchIds, completedBefore, failed: failedBefore + job.failedItems, failedBefore, jobId: job.id,
      processed: completedBefore + Math.max(0, job.totalItems - job.remainingItems), remainingIds,
      status: job.status === "cancelled" ? "cancelled" : terminal ? "completed" : "running",
      succeeded: completedBefore - failedBefore + job.succeededItems, total
    });
    if (job.status === "failed") setEnrichmentError(job.errorCode || "외부 정보 작업을 완료하지 못했습니다.");
    return terminal;
  };
  const pollLeadJob = async (jobId: string, batchIds: string[], remainingIds: string[], token: number, completedBefore = 0, failedBefore = 0, total?: number): Promise<LeadBulkJob | null> => {
    let unchanged = 0;
    let previousRemaining = -1;
    while (enrichmentPollRef.current === token) {
      await new Promise((resolve) => window.setTimeout(resolve, 1_000));
      if (enrichmentPollRef.current !== token) return null;
      const job = await getLeadBulk(jobId);
      if (applyLeadJob(job, batchIds, remainingIds, completedBefore, failedBefore, total)) return job;
      unchanged = job.remainingItems === previousRemaining ? unchanged + 1 : 0;
      previousRemaining = job.remainingItems;
      if (unchanged >= 4) {
        await postLeadBulk({ jobId, operation: "resume" });
        unchanged = 0;
      }
    }
    return null;
  };
  const runLeadEnrichmentIds = async (selectedIds: string[], completedBefore = 0, failedBefore = 0, total = selectedIds.length + completedBefore) => {
    if (!selectedIds.length) {
      setEnrichmentError("외부 정보를 불러올 리드를 선택해 주세요.");
      return;
    }
    setEnrichmentError("");
    setEnrichmentProgress({ batchIds: [], completedBefore, failed: failedBefore, failedBefore, jobId: null, processed: completedBefore, remainingIds: selectedIds, status: "running", succeeded: completedBefore - failedBefore, total });
    try {
      const token = enrichmentPollRef.current + 1;
      enrichmentPollRef.current = token;
      let completedCount = completedBefore;
      let failedCount = failedBefore;
      const completed = await runLeadBulkBatches(selectedIds, async (batchIds, remainingIds) => {
        const started = await postLeadBulk({ action: "external_info", idempotencyKey: crypto.randomUUID(), leadIds: batchIds, operation: "start" });
        const job = applyLeadJob(started, batchIds, remainingIds, completedCount, failedCount, total)
          ? started
          : await pollLeadJob(started.id, batchIds, remainingIds, token, completedCount, failedCount, total);
        if (!job || job.status !== "completed" || job.failedItems) return false;
        completedCount += job.totalItems;
        failedCount += job.failedItems;
        setSelectedLeadIds(new Set(remainingIds));
        return true;
      });
      if (completed) setSelectedLeadIds(new Set());
    } catch (error) {
      setEnrichmentProgress(null);
      setEnrichmentError(error instanceof Error ? error.message : "외부 정보 작업을 시작하지 못했습니다.");
    }
  };
  const runLeadEnrichment = () => runLeadEnrichmentIds(Array.from(selectedLeadIds));
  const cancelLeadEnrichment = async () => {
    if (!enrichmentProgress?.jobId) return;
    enrichmentPollRef.current += 1;
    try {
      const job = await postLeadBulk({ jobId: enrichmentProgress.jobId, operation: "cancel" });
      applyLeadJob(job, enrichmentProgress.batchIds, enrichmentProgress.remainingIds, enrichmentProgress.completedBefore, enrichmentProgress.failedBefore, enrichmentProgress.total);
    } catch (error) {
      setEnrichmentError(error instanceof Error ? error.message : "작업을 취소하지 못했습니다.");
    }
  };
  const retryLeadEnrichment = async () => {
    if (!enrichmentProgress?.jobId) return;
    setEnrichmentError("");
    try {
      const job = await postLeadBulk({ jobId: enrichmentProgress.jobId, operation: "retry_failed" });
      const token = enrichmentPollRef.current + 1;
      enrichmentPollRef.current = token;
      const completed = applyLeadJob(job, enrichmentProgress.batchIds, enrichmentProgress.remainingIds, enrichmentProgress.completedBefore, enrichmentProgress.failedBefore, enrichmentProgress.total)
        ? job
        : await pollLeadJob(job.id, enrichmentProgress.batchIds, enrichmentProgress.remainingIds, token, enrichmentProgress.completedBefore, enrichmentProgress.failedBefore, enrichmentProgress.total);
      if (completed?.status === "completed" && !completed.failedItems && enrichmentProgress.remainingIds.length) {
        setSelectedLeadIds(new Set(enrichmentProgress.remainingIds));
        await runLeadEnrichmentIds(
          enrichmentProgress.remainingIds,
          enrichmentProgress.completedBefore + completed.totalItems,
          enrichmentProgress.failedBefore,
          enrichmentProgress.total
        );
      }
    } catch (error) {
      setEnrichmentError(error instanceof Error ? error.message : "실패 항목을 다시 처리하지 못했습니다.");
    }
  };
  if (collapsed) {
    return (
      <aside className="flex min-h-0 items-center justify-center gap-1.5 border-r border-slate-200/80 bg-white px-1.5 py-2">
        <button
          aria-label="리드 목록 패널 펼치기"
          className="maju-button-secondary h-8 w-8 shrink-0 px-0"
          onClick={onToggleCollapsed}
          type="button"
        >
          <PanelLeftOpen className="h-3.5 w-3.5" />
        </button>
        <span className="relative inline-flex shrink-0" title={title}>
          <Radar className="h-4 w-4 text-teal-700" />
          <span className="absolute -right-2 -top-2 grid h-4 min-w-[16px] place-items-center rounded-full bg-teal-700 px-1 text-xs font-black leading-none text-white">
            {leads.length}
          </span>
        </span>
      </aside>
    );
  }

  return (
    <aside className="h-full min-h-0 overflow-y-auto bg-white lg:overflow-visible">
      <div className="flex h-full min-h-0 flex-col">
        {tabs ? null : (
          <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50 px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-black text-slate-950">{title}</p>
              <p className="mt-0.5 truncate text-xs font-medium text-slate-500">목록 {leads.length.toLocaleString()}곳</p>
            </div>
            <button
              aria-label="리드 목록 패널 접기"
              className="maju-button-secondary h-8 w-8 shrink-0 px-0"
              onClick={onToggleCollapsed}
              type="button"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          </div>
        )}
        {tabs}
        {listHeader}
        <div className="flex shrink-0 flex-col gap-1.5 border-b border-slate-100 bg-slate-50 px-3 py-2 text-[13px]">
          <div className="flex items-center gap-2 whitespace-nowrap">
            <label className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
              <input
                checked={allSelected}
                className="h-[18px] w-[18px] rounded border-slate-300 text-teal-700"
                onChange={toggleVisibleSelection}
                type="checkbox"
              />
              전체
            </label>
            <span className="min-w-0 truncate text-slate-500">{selectedLeadIds.size ? `${selectedLeadIds.size.toLocaleString()}곳 선택` : "선택 없음"}</span>
            <span className="shrink-0 text-xs text-slate-400">· {leads.length.toLocaleString()}곳</span>
            <span className="ml-auto flex shrink-0 items-center gap-1">
              <select
                aria-label="정렬 기준"
                className="h-7 rounded-md border border-slate-300 bg-white px-1.5 text-xs text-slate-700"
                onChange={(event) => setSortKey(event.target.value as LeadListSortKey)}
                value={sortKey}
              >
                {LEAD_LIST_SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              <button
                aria-label={sortDirection === "asc" ? "오름차순 (누르면 내림차순)" : "내림차순 (누르면 오름차순)"}
                className="grid h-7 w-7 place-items-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                disabled={sortKey === "default"}
                onClick={() => setSortDirection((direction) => (direction === "asc" ? "desc" : "asc"))}
                title={sortDirection === "asc" ? "오름차순" : "내림차순"}
                type="button"
              >
                {sortDirection === "asc" ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}
              </button>
            </span>
          </div>
          {outsideSelected > 0 ? (
            <div className="flex items-center justify-between text-xs text-amber-800">
              목록 밖 {outsideSelected.toLocaleString()}곳도 일괄 작업에 포함됩니다.
              <Button onClick={() => setSelectedLeadIds(new Set())} size="inline" type="button" variant="link">선택 해제</Button>
            </div>
          ) : null}
          {selectedLeadIds.size ? (
            <div className="space-y-1.5">
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-1.5">
                <select aria-label="바꿀 단계" className="h-8 min-w-0 rounded-md border border-slate-300 bg-white px-2 text-xs" onChange={(event) => setBulkStage(event.target.value)} value={bulkStage}>
                  <option value="">단계 바꾸기</option>
                  {LEAD_STAGE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
                <select aria-label="변경 사유" className="h-8 min-w-0 rounded-md border border-slate-300 bg-white px-2 text-xs" onChange={(event) => setBulkReason(event.target.value)} value={bulkReason}>
                  <option value="">사유</option>
                  {["단가 안 맞음", "기존 거래처 유지", "폐업", "이전", "미수", "결제 문제", "기타"].map((reason) => <option key={reason}>{reason}</option>)}
                </select>
                <button className="h-8 shrink-0 whitespace-nowrap rounded-md bg-teal-700 px-3 text-xs font-bold text-white disabled:opacity-50" disabled={!bulkStage || bulkBusy} onClick={() => void applyBulkStage()} type="button">
                  {bulkBusy ? "변경 중" : "적용"}
                </button>
              </div>
              <button
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-teal-200 bg-teal-50 px-3 text-xs font-black text-teal-900 hover:bg-teal-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-500"
                disabled={enrichmentProgress?.status === "running"}
                onClick={() => void runLeadEnrichment()}
                type="button"
              >
                {enrichmentProgress?.status === "running" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                {`외부 정보 불러오기 · ${selectedLeadIds.size}곳`}
              </button>
            </div>
          ) : null}
          {bulkMessage ? <p className="text-xs font-bold text-slate-600" role="status">{bulkMessage}</p> : null}
          {enrichmentProgress ? (
            <div className="rounded-lg border border-slate-200 bg-white p-2" role="status">
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-700">
                <span>{enrichmentProgress.status === "running" ? "외부 정보를 확인하고 있습니다" : enrichmentProgress.status === "cancelled" ? "작업을 취소했습니다" : enrichmentProgress.failed ? "일부 정보를 불러오지 못했습니다" : "외부 정보를 모두 불러왔습니다"}</span>
                <span className="shrink-0 tabular-nums">{enrichmentProgress.processed}/{enrichmentProgress.total}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200">
                <div className="h-full rounded-full bg-teal-600 transition-[width] duration-300" style={{ width: `${enrichmentProgress.total ? Math.round((enrichmentProgress.processed / enrichmentProgress.total) * 100) : 0}%` }} />
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">성공 {enrichmentProgress.succeeded} · 실패 {enrichmentProgress.failed} · 남음 {Math.max(0, enrichmentProgress.total - enrichmentProgress.processed)}</span>
                {enrichmentProgress.status === "running" ? (
                  <button className="h-7 rounded-md border border-slate-300 px-2 text-xs font-bold text-slate-700 hover:bg-slate-50" disabled={!enrichmentProgress.jobId} onClick={() => void cancelLeadEnrichment()} type="button">취소</button>
                ) : (
                  <span className="flex flex-wrap justify-end gap-1">
                    {enrichmentProgress.failed ? <button className="h-7 rounded-md border border-rose-200 bg-rose-50 px-2 text-xs font-bold text-rose-700 hover:bg-rose-100" onClick={() => void retryLeadEnrichment()} type="button">실패 {enrichmentProgress.failed}곳 다시 시도</button> : null}
                  </span>
                )}
              </div>
            </div>
          ) : null}
          {enrichmentError ? <p className="text-xs font-bold text-rose-700" role="alert">{enrichmentError}</p> : null}
        </div>
        <div className="max-h-[calc(100vh-260px)] min-h-0 flex-1 overflow-auto max-lg:flex-none max-lg:overflow-visible xl:max-h-none">
          {sortedLeads.length ? (
            <>
              {sortedLeads.slice(0, leadShown).map((lead, leadIndex) => {
                const confidence = getLeadConfidence(lead);
                const openDate = getPermitLeadOpenDate(lead);
                const reminder = getMapLeadReminderLabel(lead);
                const openDateShort = openDate ? openDate.slice(5).replace("-", "/") : "";
                const openDays = openDate ? Math.floor((Date.now() - new Date(`${openDate}T00:00:00+09:00`).getTime()) / 86_400_000) : null;
                const openDateBadge = openDateShort ? `개업 ${openDateShort}${openDays !== null && openDays >= 0 ? ` · D+${openDays}` : ""}` : "";
                const storeAreaLabel = formatStoreArea(lead.storeAreaSqm, areaUnit);
                const rating = typeof lead.rating === "number" || typeof lead.reviewCount === "number"
                  ? `★ ${typeof lead.rating === "number" ? lead.rating.toFixed(1) : "-"}${typeof lead.reviewCount === "number" ? ` · ${lead.reviewCount.toLocaleString()}` : ""}`
                  : "";
                const subText = [
                  deliveryResultParts(deliveryResults.get(lead.id), Date.now()).join(" · "),
                  displayIndustry(lead.industryPrimary),
                  typeof lead.distanceKm === "number" ? `${lead.distanceKm}km` : "",
                  openDateBadge,
                  storeAreaLabel || "",
                  rating
                ].filter(Boolean).join(" · ") || lead.address || "주소 확인 필요";
                const subTitle = lead.industryPrimary && displayIndustry(lead.industryPrimary) !== lead.industryPrimary ? lead.industryPrimary : undefined;
                const stageValue = toLeadStageValue(lead.status);
                return (
                  <MapListRow
                    badges={
                      <span className={`shrink-0 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs ${lead.grade ? permitGradeToneClassName(lead.grade, false) : "bg-teal-700 text-white"}`} title={confidence.reasons.join(" · ")}>
                        {lead.visitNeeded ? "방문 필요" : lead.grade ? `${lead.grade}등급` : `우선 ${confidence.score}`}
                      </span>
                    }
                    checkbox={<input aria-label={`${lead.businessName} 선택`} checked={selectedLeadIds.has(lead.id)} className="h-[18px] w-[18px] shrink-0 rounded border-slate-300 text-teal-700" onChange={() => toggleLeadSelection(lead.id)} type="checkbox" />}
                    editLabel={`${lead.businessName} 상세 열기`}
                    error={rowErrors[lead.id]}
                    icons={
                      <>
                        {reminder ? <span aria-label={reminder} className="grid h-[26px] w-[26px] place-items-center text-amber-600" role="img" title={reminder}><Clock className="h-3.5 w-3.5" /></span> : null}
                        <MapLeadChannelIcons lead={lead} places={resolvePlaceUrls({ address: lead.address, googleMapUrl: lead.googlePlaceUrl, kakaoPlaceUrl: lead.kakaoPlaceUrl, name: lead.businessName, naverPlaceUrl: lead.naverPlaceUrl })} />
                      </>
                    }
                    index={leadIndex}
                    itemRef={(el) => {
                      itemRefs.current[lead.id] = el;
                    }}
                    key={lead.id}
                    leading={favorites?.status === "ready" ? <LeadFavoriteButton busy={favorites.busyLeadId === lead.id} compact leadName={lead.businessName} onToggle={() => void favorites.toggle(lead.id)} starred={favorites.favoriteIds.has(lead.id)} /> : undefined}
                    name={lead.businessName}
                    nameTitle={[lead.businessName, lead.address].filter(Boolean).join(" · ")}
                    onEdit={() => onOpenDetail(lead.id)}
                    onSelect={() => onSelectLead(lead.id)}
                    selected={lead.id === selectedLeadId}
                    stage={
                      <StageChipSelect
                        label={`${lead.businessName} 단계`}
                        onChange={async (nextStage) => {
                          const result = await onUpdateStage(lead.id, nextStage);
                          setRowErrors((current) => {
                            const next = { ...current };
                            if (result.ok) delete next[lead.id];
                            else next[lead.id] = result.message || "단계 변경에 실패했습니다.";
                            return next;
                          });
                        }}
                        value={isSelectableLeadStatus(stageValue) ? stageValue : ""}
                      >
                        {!isSelectableLeadStatus(stageValue) ? <option value="">{lead.status || "선택"}</option> : null}
                        {LEAD_STAGE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                      </StageChipSelect>
                    }
                    subText={<><StoreSignupBadge state={mapLeadBadgeState(lead, signupStatus ?? null)} /> {subText}</>}
                    subTitle={subTitle}
                    total={sortedLeads.length}
                  />
                );
              })}
              {leadShown < sortedLeads.length ? (
                <button className="maju-button-secondary m-2 h-9 w-[calc(100%-1rem)] justify-center text-xs" onClick={() => setLeadLimit(leadShown + LIST_CHUNK)} type="button">더 보기 ({(sortedLeads.length - leadShown).toLocaleString()}곳 남음)</button>
              ) : null}
            </>
          ) : loadState === "loading" || loadState === "idle" ? (
            <div className="grid h-full min-h-[180px] place-items-center px-4">
              <LoadingState bare label="리드 불러오는 중" />
            </div>
          ) : loadState === "error" ? (
            <div className="grid h-full min-h-[180px] place-items-center px-4">
              <ErrorState bare description="네트워크 상태를 확인한 뒤 다시 시도해 주세요." message="리드를 불러오지 못했습니다." onRetry={onRetry} />
            </div>
          ) : (
            <div className="grid h-full min-h-[180px] place-items-center px-4">
              <EmptyState bare description="업종, 지역, 개시일 필터를 조정해 주세요." message="조건에 맞는 리드가 없습니다." />
            </div>
          )}
        </div>
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-3">
          <button className="maju-button-primary mb-2 h-9 w-full justify-center text-xs" onClick={onOpenTable} type="button">
            표로 보기
          </button>
          <p className="text-xs font-bold leading-5 text-slate-500">우선순위는 사업자 상태·연락처·주소·등급·신선도·리뷰를 합산합니다.</p>
        </div>
      </div>
    </aside>
  );
}
